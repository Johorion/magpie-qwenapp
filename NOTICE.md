# NOTICE

## magpie-plugin-scaffold v0.3.15

- 仓库：https://github.com/johorion/magpie-plugin-scaffold
- 许可：MIT，Copyright (c) 2026 johorion。
- 采用内容：九钩插件装配约定、`scripts/check.mjs` 的检查方法、`scripts/check-error-codes.mjs` 与 `scripts/check-ua.mjs` 的基础实现、错误路由与额度窗口语义。
- 维护者：johorion。

## 浏览器登录、桌面导入与流式模块

- 维护者：johorion，MIT 许可。
- 模块：`src/intl/browser-login.mjs` 的一次性 Chromium 窗口 + CDP 登录态读取；`src/openai-sse.mjs`、`src/stream-reader.mjs`、`src/refresh-lock.mjs` 的流式解析、刷新单飞与空闲读取不丢在飞块模式；DPAPI + Chromium AES-GCM 桌面导入边界、原子缓存、origin 闸门与统一错误外壳。
- 上述实现已归一至本仓库并由 johorion 维护。

## 千问 / QianwenApp

- 千问名称、官方图标和服务权利归原厂商所有；本插件是非官方适配层。
- `icon-official.png` 是用户提供的官方应用图标，仅用于供应商与插件标识。
- 端点、Cookie 形状、register、HMAC 签名、请求字段与 SSE 行为来自用户提供的本地脱敏协议事实及实测；未复制许可不完整仓库的实现代码。
- `src/wsg.mjs` 只嵌入用户确认可公开的非个人密文/key=IV 常量并派生 record secret；账号与设备秘密只经参数传递，不写入该模块或日志。

本项目由 johorion 维护，以 MIT 发布，Copyright (c) 2026 johorion；完整正文见 `LICENSE`。
