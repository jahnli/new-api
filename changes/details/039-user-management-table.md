# 用户管理与共享表格交互

**日期**: 2026-12-11

## 用户统计与表格

- 用户列表及搜索返回有效订阅、统计用量、常用模型与启用／禁用人数；人数遵循筛选条件并排除已删除及其他状态。对内统计当前自然月，对外统计全部时间，详见 [对外模式](075-external-mode.md)。
- 有效订阅使用其已用／总额；无订阅按统计期消耗加钱包余额计算总额。显式订阅状态避免查询失败被误判，无效分母不绘制进度。
- 共享“使用量”列展示 Token、费用、请求次数和每亿 Token 单价，列头可切换四项服务端排序；默认按创建时间降序，排序或筛选变化重置分页，行 ID 使用用户 ID 保持跨页选择稳定。
- 用户列表对内默认每页 10 条、对外 100 条，桌面与移动端一致；每页数量优先使用 URL 参数，没有参数时使用当前模式的默认值。调整分页只更新 URL，不读写 `localStorage`，已有本地分页偏好不再生效。
- “任职概况”合并部门、职级和入职日期；角色、状态使用列头单选筛选，公司选项来自服务端去重列表。分组展示基础倍率，加载失败仅显示名称。
- 时间列第一行显示最后登录时间，第二行显示创建时间，格式均为 `YYYY-MM-DD HH:mm:ss`。悬停或用键盘聚焦图标可查看对应标签。时间格式、提示和字体样式由 `@semi-intl/avatar` 0.5.2 的活动时间组件提供。
- 用户管理与部门人员列表共享列、资料卡和分析入口，保留溢出提示、空值及演示脱敏行为。

## 创建与编辑用户

- 桌面弹窗左栏显示账户字段，右栏显示角色、成本中心等扩展字段，中间的竖线延伸至较高一栏的底部。窄屏按相同顺序上下排列，以横线分隔。两栏共用表单校验和保存操作。
- 角色和成本中心省略字段下方的说明文字。选中 BP（对外称“销售”）后可配置数据总览可见部门。对外模式下，客户类型直接接在部门相关字段之后，付费客户可选结算方式，编辑已有用户时可绑定销售。分组选择器在左栏显示基础倍率。

## 成本中心与分组

- 可配置一个成本中心，以单元素部门 JSON 数组保存并校验公司 ID、部门 ID 和名称，不允许公司根节点；支持回填和清除，完整路径不含公司名。
- 仅在原 `department_name` 为空时用成本中心路径补齐。数据总览按成本中心归属统计本地用户，包含无平台身份成员，原部门信息仍可展示但消费不重复计算。
- 管理员改用户分组时，在同一事务同步全部固定分组 API 密钥并失效缓存；空分组密钥继续继承，`auto` 保留自动路由。

## 用户操作

- 单个及批量禁用均可选“立即禁用”或“定时禁用”。立即禁用在请求内更新账户状态并清除已有计划，发布认证缓存更新；账户状态发生变化时撤销全部会话，前端提示禁用成功。定时禁用从明天起选取日期，以浏览器当地零点换算为时间戳，不再显示时区提示；仅写入 `disable_at`，实际停用由外部任务执行。
- 单用户禁用弹框的两种模式均支持点击外部关闭。单个与批量禁用共用的定时面板采用弹性布局及固定间距，避免打开日期选择器时弹框被拉高变形。
- 状态列显示计划禁用时间，与上方状态文字左对齐，使用与用户 ID 相同的弱化文字配色，字号为主题小号文字加 1px；独立标记次级文字，避免被表格统一字号覆盖。状态列关闭徽章及请求次数悬停提示，请求次数仍由使用量列展示。
- 行菜单可取消计划。账户重新启用、提升角色或删除时清除计划，普通资料编辑保留计划。
- 立即禁用、设置与取消计划均需绑定目标用户及操作的一次性验证，定时操作还绑定所选时间。服务端在事务内复核管理员与目标账户权限，拒绝已到期的定时时间，并为成功操作写入审计记录。
- 用户删除经确认及绑定目标的 `admin.user.delete` 身份验证后提交，成功刷新列表；超级管理员账户删除入口禁用。
- 批量启用、禁用、删除和改分组逐用户调用现有接口；敏感操作使用绑定目标及动作的一次性凭证，取消验证即停止后续项。
- 跳过当前用户、同级／更高权限、已删除或已为目标状态的账号；改分组先读最新详情，保留其他资料。处理期间防重复提交，结束汇总成功、失败、跳过和未处理项，保留失败及未处理勾选。

## 共享悬停提示

- 普通提示共用全局 100ms 延迟，表头说明零延迟；键盘聚焦、减少动态效果和脱敏内容保持一致，不回退原生 `title`。
- `TextTooltip`、`DescriptionTooltip` 复用公共原语，溢出检测共享尺寸与字体监听；长文本桌面悬停、移动端点击展开，额外明细不受仅溢出显示限制。
- 徽章与复制提示识别外层浮层，避免嵌套冲突；可按场景关闭冗余提示而保留复制和无障碍名称。异步日志详情见 [使用日志](056-usage-logs-user-column.md)。

## 实现入口

- `controller/user.go`、`model/user.go`、`model/log.go`、`common/page_info.go` — 统计、筛选、排序、成本中心与分组事务。
- `web/src/features/users/components/shared-user-columns.tsx`、`web/src/features/users/components/users-table.tsx` — 共享列、跨页选择与分模式分页。
- `web/src/features/users/components/users-mutate-drawer.tsx` 统一加载和保存表单。`user-account-fields.tsx` 与 `user-extension-fields.tsx` 分别渲染账户和扩展字段，`user-group-field.tsx` 负责分组选择及倍率展示，三个组件均位于同目录。
- `web/src/features/users/lib/user-form.ts` 合并两组校验规则、默认值与提交参数。`user-account-form.ts` 保留基础账户转换，`user-form-extensions.ts` 处理成本中心、可见部门、角色和对外运营属性的回填与提交，兼容旧单销售数据。
- `web/src/hooks/use-table-url-state.ts` — 支持通过 `pageSizeStorageKey: false` 关闭每页数量的本地存储读写。
- `web/src/features/users/hooks/use-bulk-user-actions.ts`、`web/src/features/users/components/users-delete-dialog.tsx` — 批量与删除。
- `controller/user.go`、`model/user_disable_schedule.go`、`model/user.go` — 立即禁用并清除计划、更新认证缓存及撤销会话；返回计划时间、设置与清除计划、处理账户状态及角色变化。
- `service/security_verification.go`、`web/src/features/auth/secure-verification/types.ts` — 绑定验证动作、目标及定时时间。
- `web/src/features/users/components/` 下的 `data-table-row-actions.tsx`、`data-table-bulk-actions.tsx` 与 `user-disable-timing.tsx` 共用时间选择流程，`web/src/components/date-picker.tsx` 提供日期选择，`shared-user-columns.tsx` 展示计划时间。
- `web/src/features/users/api.ts`、`web/src/features/users/types.ts`、`web/src/features/users/lib/user-actions.ts` — 传递禁用操作与计划时间并提示结果。`web/src/i18n/static-keys.ts` 与 `web/src/i18n/locales/` 下七种语言文件覆盖操作、校验和结果文案。
- `web/src/components/text-tooltip.tsx`、`web/src/components/description-tooltip.tsx`、`web/src/hooks/use-overflow.ts` — 提示及共享溢出观察。
- `web/src/components/data-table/core/column-header.tsx`、`web/src/components/data-table/core/column-filter-header.tsx` — 多排序字段与列头筛选。
