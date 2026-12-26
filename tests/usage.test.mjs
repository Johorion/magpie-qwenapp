import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseCreditsUsage } from "../src/usage.mjs"
import { createQwenRuntime } from "../src/runtime.mjs"
import { jsonResponse, syntheticAuth } from "./helpers.mjs"

const NOW = Date.UTC(2026, 11, 26, 13, 30, 0)
const FIVE_HOUR_RESET = NOW + 5 * 3600 * 1000
const WEEKLY_RESET = NOW + 7 * 24 * 3600 * 1000
const CREDIT_EXPIRY = NOW + 10 * 24 * 3600 * 1000

function creditsPayload(overrides = {}) {
  return {
    traceId: "synthetic-trace",
    httpCode: 200,
    success: true,
    data: {
      scopes: [
        { scope: "WEEKLY", usedPercent: 1, freqBalance: 1, freqTotal: 1200, refreshAt: WEEKLY_RESET },
        { scope: "5H", usedPercent: 1, freqBalance: 1, freqTotal: 540, refreshAt: FIVE_HOUR_RESET },
      ],
      creditsRemain: true,
      totalBalance: 937,
      creditsDetail: [
        { entitlementCode: "free_credits", displayName: "体验积分", balance: 937, total: 2000, expireAt: CREDIT_EXPIRY },
      ],
      ...overrides,
    },
  }
}

function runtimeFor(t, fetchImpl) {
  const cacheRoot = mkdtempSync(join(tmpdir(), "qwenapp-usage-"))
  t.after(() => rmSync(cacheRoot, { recursive: true, force: true }))
  return createQwenRuntime({ fetchImpl, cacheRoot, sleep: async () => {} })
}

test("解析 5H、WEEKLY 与积分余额，保留真实读数", () => {
  const usage = parseCreditsUsage(creditsPayload(), { now: NOW })
  assert.deepEqual(usage, {
    windows: [
      {
        name: "5小时额度",
        used: 1,
        span: 18000,
        display: "已使用 1%",
        amount: 1,
        limit: 540,
        unit: "积分",
        resetsAt: new Date(FIVE_HOUR_RESET).toISOString(),
      },
      {
        name: "7天额度",
        used: 1,
        span: 604800,
        display: "已使用 1%",
        amount: 1,
        limit: 1200,
        unit: "积分",
        resetsAt: new Date(WEEKLY_RESET).toISOString(),
      },
      {
        name: "体验积分",
        balance: 937,
        balanceText: "937 积分可用",
        unit: "积分",
        aside: true,
        display: "937 积分可用",
      },
    ],
  })
})

test("usedPercent 缺失时由已用积分/总额计算，0 显示未消耗", () => {
  const usage = parseCreditsUsage(creditsPayload({
    scopes: [
      { scope: "5H", freqBalance: 270, freqTotal: 540, refreshAt: FIVE_HOUR_RESET },
      { scope: "WEEKLY", freqBalance: 0, freqTotal: 1200, refreshAt: WEEKLY_RESET },
    ],
  }), { now: NOW })
  assert.equal(usage.windows[0].used, 50)
  assert.equal(usage.windows[0].display, "已使用 50%")
  assert.equal(usage.windows[1].used, 0)
  assert.equal(usage.windows[1].display, "未消耗")
})

test("creditsRemain=false 且没有可用积分时窗口按耗尽处理", () => {
  const usage = parseCreditsUsage(creditsPayload({
    creditsRemain: false,
    totalBalance: 0,
    creditsDetail: [],
  }), { now: NOW })
  assert.equal(usage.windows[0].used, 100)
  assert.equal(usage.windows[0].display, "额度已用尽")
  assert.equal(usage.windows[1].used, 100)
  assert.equal(usage.windows[2].balance, 0)
})

test("creditsRemain=false 但仍有未过期体验积分时保留窗口读数", () => {
  const usage = parseCreditsUsage(creditsPayload({ creditsRemain: false }), { now: NOW })
  assert.equal(usage.windows[0].used, 1)
  assert.equal(usage.windows[1].used, 1)
})

test("无效或缺少额度窗口的响应明确报错，不伪造读数", () => {
  assert.throws(() => parseCreditsUsage(null), /不是 JSON 对象/)
  assert.throws(() => parseCreditsUsage({ success: false, httpCode: 200, data: {} }), /未成功/)
  assert.throws(() => parseCreditsUsage({ success: true, httpCode: 500, data: {} }), /未成功/)
  assert.throws(() => parseCreditsUsage({ success: true, httpCode: 200, data: null }), /缺少 data/)
  assert.throws(() => parseCreditsUsage(creditsPayload({ scopes: [] })), /没有可用/)
  assert.throws(() => parseCreditsUsage(creditsPayload({
    scopes: [{ scope: "5H", refreshAt: FIVE_HOUR_RESET }],
  })), /没有可用/)
})

test("runtime.usage 请求固定额度端点并带上 Cookie，不回传凭据", async (t) => {
  const calls = []
  const runtime = runtimeFor(t, async (url, init) => {
    calls.push({ url: String(url), method: init.method, headers: new Headers(init.headers) })
    return jsonResponse(creditsPayload())
  })
  const usage = await runtime.usage(syntheticAuth())
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, "https://member.qianwen.com/api/entitlement/credits/query")
  assert.equal(calls[0].method, "GET")
  assert.match(calls[0].headers.get("cookie") || "", /tongyi_sso_ticket=synthetic-ticket/)
  assert.equal(calls[0].headers.get("origin"), "https://www.qianwen.com")
  assert.equal(calls[0].headers.get("referer"), "https://www.qianwen.com/")
  assert.equal(calls[0].headers.get("user-agent")?.includes("TONGYI_DESKTOP/"), true)
  assert.equal(usage.windows.length, 3)
  assert.equal(usage.windows[0].used, 1)
  assert.equal(usage.error, undefined)
  assert.doesNotMatch(JSON.stringify(usage), /synthetic-ticket|synthetic-ticket-hash/)
})

test("runtime.usage 遇到登录失效时返回 signIn=expired 并脱敏", async (t) => {
  const runtime = runtimeFor(t, async () => jsonResponse({ message: "未登录" }, 401))
  const usage = await runtime.usage(syntheticAuth())
  assert.deepEqual(usage.windows, [])
  assert.equal(usage.signIn, "expired")
  assert.match(usage.error, /额度读取失败/)
  assert.doesNotMatch(JSON.stringify(usage), /synthetic-ticket|synthetic-ticket-hash|synthetic-xsrf/)
  assert.ok(!Object.hasOwn(usage, "used"))
})

test("runtime.usage 网络失败与未登录都不伪造 used:0", async (t) => {
  const offline = runtimeFor(t, async () => { throw new TypeError("synthetic offline") })
  const failed = await offline.usage(syntheticAuth())
  assert.deepEqual(failed.windows, [])
  assert.match(failed.error, /额度读取失败/)
  assert.doesNotMatch(JSON.stringify(failed), /"used"\s*:\s*0/)
  const anonymous = await offline.usage(null)
  assert.deepEqual(anonymous, { error: "未登录千问", windows: [] })
})
