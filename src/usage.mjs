const CREDIT_WINDOWS = Object.freeze([
  Object.freeze({ scope: "5H", name: "5小时额度", span: 18000 }),
  Object.freeze({ scope: "WEEKLY", name: "7天额度", span: 604800 }),
])

function finiteNonNegative(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined
}

function integerNonNegative(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined
}

function percent(value) {
  return Math.round(Math.min(100, Math.max(0, value)) * 100) / 100
}

function isoTime(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined
  const time = new Date(value)
  return Number.isNaN(time.getTime()) ? undefined : time.toISOString()
}

function percentText(value) {
  return String(Number(value.toFixed(2)))
}

function creditDetailsOf(data) {
  if (!Array.isArray(data.creditsDetail)) return []
  return data.creditsDetail.filter((item) => item && typeof item === "object" && !Array.isArray(item))
}

function hasRemainingCredit(data, details, now) {
  if (Number.isFinite(data.totalBalance) && data.totalBalance > 0) return true
  return details.some((item) => {
    if (item.entitlementCode !== "free_credits" && item.entitlementCode !== "general_credits") return false
    if (typeof item.balance !== "number" || !Number.isFinite(item.balance) || item.balance <= 0) return false
    if (item.expireAt === undefined || item.expireAt === null) return true
    return typeof item.expireAt === "number" && Number.isFinite(item.expireAt) && item.expireAt > now
  })
}

function quotaWindow(config, raw, exhausted) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const usedCredits = integerNonNegative(raw.freqBalance)
  const limit = integerNonNegative(raw.freqTotal)
  let used = finiteNonNegative(raw.usedPercent)
  if (used === undefined && usedCredits !== undefined && limit > 0) used = usedCredits / limit * 100
  if (exhausted) used = 100
  if (used === undefined) return undefined
  used = percent(used)
  const window = {
    name: config.name,
    used,
    span: config.span,
    display: exhausted ? "额度已用尽" : used === 0 ? "未消耗" : `已使用 ${percentText(used)}%`,
  }
  if (usedCredits !== undefined) window.amount = usedCredits
  if (limit !== undefined) window.limit = limit
  if (usedCredits !== undefined && limit !== undefined) window.unit = "积分"
  const resetsAt = isoTime(raw.refreshAt)
  if (resetsAt) window.resetsAt = resetsAt
  return window
}

export function parseCreditsUsage(payload, { now = Date.now() } = {}) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("千问额度响应不是 JSON 对象")
  }
  if (payload.success !== true || Number(payload.httpCode) !== 200) {
    throw new Error("千问额度请求未成功")
  }
  const data = payload.data
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("千问额度响应缺少 data")
  }
  const scopes = Array.isArray(data.scopes) ? data.scopes : []
  const details = creditDetailsOf(data)
  const totalBalance = integerNonNegative(data.totalBalance)
  const exhausted = data.creditsRemain === false && !hasRemainingCredit(data, details, now)
  const windows = []
  for (const config of CREDIT_WINDOWS) {
    const raw = scopes.find((item) => item && typeof item === "object" && item.scope === config.scope)
    const window = quotaWindow(config, raw, exhausted)
    if (window) windows.push(window)
  }
  if (windows.length === 0) throw new Error("千问额度响应没有可用的 5H/WEEKLY 窗口")
  if (totalBalance !== undefined) {
    const primary = details.find((item) =>
      item.entitlementCode === "free_credits" || item.entitlementCode === "general_credits")
    const label = typeof primary?.displayName === "string" && primary.displayName.trim()
      ? primary.displayName.trim().slice(0, 40)
      : "可用积分"
    const balanceText = `${totalBalance} 积分可用`
    windows.push({
      name: label,
      balance: totalBalance,
      balanceText,
      unit: "积分",
      aside: true,
      display: balanceText,
    })
  }
  return { windows }
}
