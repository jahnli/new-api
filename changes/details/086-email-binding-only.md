# 账户邮箱仅允许首次绑定

**日期**: 2026-11-30

- “安全与访问”的账户绑定区域中，已绑定邮箱显示地址和不可点击的“已绑定”按钮，不再提供“更改”入口；绑定弹框仅对未绑定邮箱的用户开放。
- 邮箱为空的用户仍可首次绑定，沿用敏感操作身份复核、邮箱策略、地址占用检查、验证码过期与一次性确认流程。
- 服务端在启动绑定时拒绝已有邮箱的账户，并在创建、重发和确认绑定的事务内复核账户邮箱与流程中的原邮箱均为空。此前签发的邮箱更改流程也不能继续，防止旧页面或直接请求绕过限制。
- 已绑定邮箱的拒绝响应使用 HTTP 403 和 `EMAIL_ALREADY_BOUND`；对应提示补齐英文、简繁中文、法文、日文、俄文和越南文。此项限制适用于用户自助绑定接口，不新增管理员邮箱管理能力或数据库迁移。

## 实现入口

- `model/email_binding.go` — 在共用事务校验中限制首次绑定，覆盖流程创建、重发与确认。
- `service/email_binding.go`、`controller/secure_verification.go` — 启动时拦截已有邮箱，返回固定错误码和状态。
- `web/src/features/security/components/account-bindings.tsx`、`web/src/features/security/components/dialogs/email-bind-dialog.tsx` — 已绑定邮箱入口禁用及弹框、提交限制。
- `web/src/lib/server-error-message.ts`、`web/src/i18n/static-keys.ts`、`web/src/i18n/locales/{en,zh,zh-TW,fr,ja,ru,vi}.json` — 错误映射与七种语言提示。

## 验证与范围

- 以已合入的上游提交 `04dfcbb7128982d78b63a2ecb15f6d20c7305f44` 为固定比较基线：其邮箱绑定校验与前端仍允许更改，本条记录本地增加的首次绑定限制。
- 本次功能修改已执行 `go build ./...`；在 `web/` 执行 `bunx --no-install tsgo -b`、`bun run build`、针对改动文件的 `bunx --no-install oxlint -c .oxlintrc.json` 和 `bunx --no-install oxfmt --check`，均通过；`bun run i18n:sync` 完成，七种语言均包含新增提示。
- `bun run typecheck` 因当前 Bun 缺少 `check` 命令失败，类型检查改用上述已安装的 `tsgo` 完成。按项目要求未新增、修改或运行测试；三库兼容验证因缺少可用 MySQL、PostgreSQL 和 Docker 环境受阻，未宣称已验证。
