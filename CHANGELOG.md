# Changelog

## 0.2.0-beta.4 — 2026-12-26

- 新增真实额度读取：请求 `member.qianwen.com/api/entitlement/credits/query`，显示 5 小时额度、7 天额度、重置时间和可用积分。
- 额度读取失败或登录失效时返回明确错误并保留 `signIn` 语义，不再固定返回“额度未知”。
- 补充额度解析、runtime 请求、脱敏与失败路径的离线测试；同步更新检查脚本与上架元数据。
