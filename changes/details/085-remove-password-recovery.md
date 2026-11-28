# 移除自助找回密码

**日期**: 2026-11-28

- 登录页不再显示“忘记密码”入口，删除找回邮件表单与重置确认页面，以及对应的请求封装、类型、校验规则和倒计时常量。
- 前端移除 `/forgot-password`、`/reset`、`/user/reset` 路由，并同步生成路由树；旧邮件中的找回链接不再提供重置页面。
- 后端不再注册 `GET /api/reset_password` 和 `POST /api/user/reset`，无法通过原匿名接口发送找回邮件或凭找回令牌重置密码。
- 已登录用户修改密码与管理员密码管理保留。此项不修改用户密码、会话或数据库结构；历史控制器、模型实现及已有翻译仍保留，但找回控制器不再暴露为 HTTP 接口。

## 实现入口

- `router/api-router.go` — 移除两个匿名密码找回接口的注册。
- `web/src/features/auth/sign-in/components/user-auth-form.tsx` — 移除登录页找回入口。
- `web/src/features/auth/api.ts`、`constants.ts`、`types.ts`、`index.ts` — 清理找回密码的前端请求、定义及导出。
- `web/src/routes/__root.tsx`、`web/src/routeTree.gen.ts` — 清理相关路由引用与静默登录豁免项。

原 `web/src/features/auth/forgot-password/`、`web/src/features/auth/reset-password-confirm/` 及三条相关页面路由文件已删除。
