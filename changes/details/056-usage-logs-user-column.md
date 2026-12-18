# 使用日志、请求内容与审计

**日期**: 2026-12-18

## 日志查询与身份

- 使用、任务及常规审计批量补充显示名、真实头像、平台身份和性别，首屏可展示身份，完整资料按权限悬停加载；管理员“仅自己”范围仍显示身份，不将是否显示用户列与资料读取权限混同。
- 日志用户列复用共享头像和资料卡，启用聊天跳转时按 [#042](042-user-profile-hover-card.md) 选择钉钉或飞书。普通日志移动端卡片仅在敏感信息可见且有飞书 Open ID 时提供飞书入口。演示模式遮蔽真实身份并停止详情请求。任务详情同步真实头像，插件作者与安全链接置于悬停提示。
- 使用与审计保存原始 User-Agent，最多 512 个 Unicode 字符；新审计只写顶层字段，旧重复元数据兼容读取，错误日志同步记录客户端信息，仅影响新记录。
- 普通日志支持时间、类型、角色、用户、分组、渠道、请求及上游请求 ID 筛选。模型可多选或自定义，逗号多值作 OR 匹配；渠道可搜索下拉，启用、优先级及权重排序，后端兼容 ID 精确和名称不区分大小写包含匹配。
- 渠道位于主筛选，请求 ID 位于默认收起的高级筛选。桌面端可手动展开高级筛选，展开按钮不显示条件数。日志类型分页独立，默认每页 10 条，详情固定右侧。
- 从用户管理或数据总览的部门人员列表进入「用户统计」，在「近期使用日志」中打开「日志详情」后，点击详情弹框外部只关闭详情。「用户统计」保持打开，所选时间范围和日志页码不变。
- 普通日志中，管理员可在桌面筛选栏右上角的「展开 / 收起」按钮旁切换「全部 / 仅自己」。选中「仅自己」即可启用「重置」，无需设置其他条件。移动端在筛选抽屉中切换，「仅自己」计为一项筛选条件。
- 点击「重置」后，管理员回到「全部」，普通用户仍只能查看本人的日志。其他筛选条件和分页一并恢复默认值。
- 普通日志桌面端的「模型」列默认宽度为 200px，「IP 地址」列为 140px。「令牌」列默认宽度和最大宽度均为 95px，名称和分组信息超出时截断。「渠道」列仅超级管理员可见，默认宽度和最大宽度均为 90px。
- 渠道、重试链和分组倍率等敏感详情仅超级管理员可见；计费来源与工具附加费标记持续展示。隐藏敏感信息时，费用列仅将金额数字替换为 `•••`，保留计费来源图标、徽标及货币符号；详情中的价格仅将数字替换为 `••••`，保留标签、分隔符、币种和单位，并禁止打开详情弹框，切换隐藏时自动关闭已打开的详情。恢复显示后展示实际值，演示模式仍使用 `*` 掩码。模型下方的请求处理标记直接显示「已处理 · 插件名称」，多个名称去重后合并显示，长名称可悬停查看完整内容。

## 模型映射与请求协议

- 超级管理员可在安全审计设置的「使用日志」中切换「显示模型映射详情」（`audit_setting.show_model_mapping_details`）。保存后刷新站点状态。默认开启，旧版状态接口未返回该字段时也按开启处理。桌面端悬停模型、移动端点按模型可查看可用的请求模型、上游请求模型和响应模型。关闭后对其他用户保留模型名称，隐藏映射详情和响应模型不一致提示，设置说明同步提示超级管理员仍可查看；超级管理员自身始终可见。开关仅影响列表展示，日志记录和接口返回的模型数据不变。
- 消费与错误日志在桌面端「客户端」列、移动端时间旁显示传输方式。请求 ID 以 `-ws-数字` 结尾或路径为 `/v1/realtime` 时显示 `WS`，不显示请求体大小。正常的 `WS` 标签在悬停或键盘聚焦时显示 WebSocket 全称。其他请求有路径或大小时显示 `HTTP`。两者均缺失但能识别协议不匹配时显示「API 协议」，否则隐藏标记。
- HTTP 请求体大小按界面语言格式化，保留零值。移动端启用「客户端」列后才显示大小和不匹配警告。客户端或协议不匹配时，对应标签显示橙色警告图标。悬停或键盘聚焦可查看原因，协议提示同时给出当前和建议使用的接口。
- 大小标签按原始字节数分级（1 MB = 1,000,000 字节）。小于 3 MB 时使用默认色，悬停提示「请求体大小」。达到 3 MB 时显示警告色，达到 10 MB 时显示红色。显示值的四舍五入不影响分级。
- 客户端按原始 User-Agent 和请求模型判断。Claude CLI 或 Claude Code 调用 GPT、Codex 调用 Claude 时提示不匹配。通用 HTTP 客户端和无法识别的模型别名不触发客户端警告。
- 协议按客户端发起请求时的路径判断。缺少路径时读取协议转换链的首个有效值，请求内容弹框还可使用留存的 `relay_format`。Claude 对话模型建议使用 `/v1/messages`，其他对话模型建议使用 `/v1/responses`，并兼容 `/v1/responses/compact`。任务请求、非对话路径和无法识别的协议不触发协议警告。
- 日志详情中，能看到「请求转换」路径时，协议警告显示在路径上，否则显示在「请求协议」标签上。请求内容弹框在「请求信息」的 IP 地址下方显示协议警告。两处均不展示请求体大小。
- 中继在解压和改写前记录非 GET 请求体的字节数，不含请求头。记录结果写入消费与错误日志的公开字段 `other.request_size`，无需开启请求内容留存。对压缩请求，大小以收到的压缩包体为准。优先使用已知的 `Content-Length`，长度未知时累计读取字节数，读到 EOF 才记录。未知长度的上传中断或未读完时不写入大小。Responses WebSocket 每轮按原始客户端消息单独记录。

## Token 汇总与导出

- 普通日志支持按请求发生时记录的 API 密钥名称筛选。输入关键词可忽略大小写匹配部分名称，即使密钥后来改名或删除，仍可按旧名查询。选中候选项后按所属用户 ID 和完整名称匹配，同一用户的同名密钥合并展示。筛选条件保存在 URL 中，列表、统计与 XLSX 导出共用。
- 个人范围默认列出本人最近使用的最多 10 个密钥名称。管理员在「全部」范围输入关键词后可按用户名区分候选，搜索最多返回 20 项。「仅自己」按当前登录用户 ID 限定日志，保留管理员可见的明细。
- 普通用户查看个人日志、管理员切换到「仅自己」时，统计栏均按当前筛选条件展示本人的 Token 总量、单价和缓存命中率。展开 Token 提示可查看分类明细。「全部」范围仅超级管理员可查看这三项指标及明细。
- 单价为每百万 Token 的平均费用。Token 总量为零时显示 `-`，隐藏敏感信息时单价与使用量一同以 `••••` 遮蔽。
- 按密钥名称筛选时，统计和导出均根据匹配的消费日志还原输入、输出、缓存读取和缓存写入。其他查询沿用主库 `quota_data` 汇总。四类 Token 与主统计一次返回，RPM/TPM、金额与百分比复用语言相关格式化。
- 汇总缓存命中率为缓存读取 ÷（非缓存输入 + 缓存读取 + 缓存写入），无输入显示占位符，保留一位小数；隐藏敏感信息时显示 `••••`。单条明细按 usage_semantic 区分 OpenAI 输入已含缓存与 Anthropic 输入不含缓存，旧日志回退 claude 标记；包含各时长写入缓存，输出不参与分母，无输入或数量不一致显示 `-`，保留两位小数。
- 单条 Token 点击打开分类，移出数值和浮层后延迟关闭；总量、输入/输出、缓存明细复用共享组件。
- 仅超级管理员可从全部或个人范围导出 XLSX，使用界面当前筛选草稿，无需先查询；个人接口仍强制当前用户。支持取消、单用户去重、全局并发限制和十分钟超时，单次流式读取后落临时文件，明细与汇总同源并受 Excel 行数上限保护。
- 导出按当前货币或额度单位换算，订阅优先取实际消费，金额以十进制额度累计、八位小数数值写入；输入按 usage 语义扣除已包含缓存，缓存分项不重复相加。说明保留订阅消费与钱包实扣差别、筛选边界和尾差，演示模式遮蔽费用和渠道，请求传递浏览器时区，文件名标明筛选范围。

## 请求内容留存

- `RecordRequestMessageEnabled` 默认关闭，在安全审计设置中独立配置；中继异步保存文本、多模态占位、生图/编辑 Prompt 及请求参数，按 request_id 关联日志并截断超长内容。
- Responses WebSocket 的首次请求及连接复用后的每次 `response.create` 均使用同一采集逻辑，按该次请求 ID 留存用户输入和参数，标记为流式请求；没有可留存用户输入时不写入记录，渠道重试不重复采集。仅对开启留存后的新请求生效，历史缺失内容不会自动补回。
- 管理端批量读取与通知接口仅超级管理员可用，POST body 承载批量 ID；普通日志界面非超级管理员或演示模式不加载、不开放完整内容入口。
- 摘要仅截断展示，点击查看完整会话。请求内容弹框顶部使用中号用户头像。弹框支持整组展开/收起、逐消息复制反馈，消息、请求参数与运行信息独立滚动。运行信息按权限展示耗时、Token、费用、渠道、令牌、映射、IP 等。

## 审计分类与异常时段

- 常规审计支持登录、订阅、余额、账户安全、操作及 Access Token 分类。额度/订阅成功事件归属被操作用户并记录操作者、增减前后与订阅关联；失败保留操作审计，颜色区分增加、减少和覆盖。
- 常规审计用户筛选按当前用户名或显示名包含匹配，去除首尾空格并转义 LIKE 特殊字符；从主库找用户 ID 后查询独立日志库，兼容中文组合输入。
- 异常时段、图片及 SMTP 审计整合在审计日志页，仅超级管理员可访问，旧安全审计路由保留重定向，各类分页筛选隔离。图片保存及审计开关见 [#058](058-online-image-generation.md)。
- 异常时段审计使用结构化 off_hours 配置，默认启用、窗口 03–07 时，支持时间和用户筛选、按天数排序、常用模型及日志详情。旧版审计配置仍按兼容逻辑转换；关闭时提示配置引导。

## 通知及发送前预览

- 只有超级管理员可预览和发送请求通知。桌面端和移动端的「全部」「仅自己」均支持快捷通知。消费或错误日志包含有效用户 ID 和请求 ID、敏感信息可见且未开启演示模式时，悬停异常标签可看到「发送通知」及预选类型，点击打开确认框。也可从日志详情或请求内容中的「通知」按钮进入。
- 管理员、BP（对外为销售）和普通用户在各自可见的日志中点击异常标签时，只显示短暂的警告提示。超级管理员在演示模式、列表隐藏敏感信息或日志缺少必要标识时，点击标签也只显示提示。
- 常规选项包括非工作内容、安全风险、频繁请求和模型切换。仅模型切换要求选择已启用且关联模型的供应商系列，后端校验后填充名称。
- HTTP 日志的 `other.request_size` 为正安全整数时，超级管理员可从日志详情或请求内容手动选择「请求体过大」（`request_body_too_large`），小于 3 MB 也可选择。预览和发送时，服务端均拒绝缺失或非正的 `request_size`。
- 从警告色或红色的大小标签打开通知时，始终预选「请求体过大」。从客户端或协议警告、常规通知按钮进入时，弹框保留常规选项，并按下表预选类型。三种不匹配选项最多显示一项。每次打开都会重新判断，点击「发送」后才投递。

| 检测结果 | 默认选项 |
| --- | --- |
| 仅客户端不匹配 | 客户端与模型匹配 |
| 仅协议不匹配 | 协议切换 |
| 客户端和协议均不匹配 | 客户端与协议不匹配 |
| 均未检测到不匹配 | 非工作内容，不显示以上三项 |

- 「客户端与协议不匹配」（`client_protocol_mismatch`）在预览和发送时都由服务端校验，两项不匹配必须同时成立。通知分三段展示请求模型、当前客户端和协议、带灯泡图标的调整建议。GPT 推荐 Codex 和 OpenAI Responses（`/v1/responses`），Claude 推荐 Claude Code 和 Anthropic Messages（`/v1/messages`）。
- 「请求体过大通知」使用橙色模板，预览和飞书卡片共用独立配图 `web/public/notice/request-body-too-large.png`。正文按十进制单位显示本次请求体大小，最多保留一位小数，提示响应变慢、超时或失败的风险。三条建议分别说明如何压缩文件并移除多余附件、减少会话轮数或清理无关历史消息，以及为无关任务开启新会话。
- 「协议切换」（`openai_responses`）按请求路径识别当前协议，服务端识别失败时尝试读取 `relay_format`，仍无法识别则显示未知提示。通知分别列出 Claude 和其他对话模型的接入建议，不会自动修改客户端配置。
- 异常时段通知校验用户、实际起止时间及正请求次数，并与请求通知共用收件人、响应式预览弹框、语言及错误重试；预览不发送消息，加载失败或刷新中不可发送，发送中防重复提交。
- 两类通知共用预览布局。宽屏左侧集中展示收件人和可用选项，右侧留出更多空间预览通知，窄屏上下排列。请求通知类型以紧凑的图标列表呈现，勾选标记显示当前类型，选择模型切换时在该选项下方显示目标模型系列。弹框打开时焦点落在内容区，关闭时不自动聚焦原触发按钮。
- 目标模型系列复用共享可搜索下拉，列表最大高度为 24rem（默认字号下 384px），同时限制在弹层可用高度减去 0.5rem 的范围内；超出内容在列表内滚动，展示更多供应商选项。
- 请求通知按用户公司配置选择飞书/钉钉及独立平台身份；公司缺失、不存在或未设平台时才回退邮箱。公司停用、凭据不全或身份无效直接报错，邮件校验邮箱与 SMTP。异常时段通知按所属公司飞书应用发送，凭据规则见 [#026](026-feishu-credentials.md)。正式发送最长 90 秒。
- 预览和发送共用七种语言的文案。安全风险、频繁请求及异常时段采用红色，非工作内容、模型切换、客户端或协议不匹配及请求体过大采用橙色。合并通知与客户端匹配通知共用 `web/public/notice/client-model-match.png`，协议切换使用 `web/public/notice/protocol-switch.png`。安全风险分项说明，频繁请求提示检查脚本、并发和重试。模型切换显示当前与目标系列，提示无法保证可用性并尽快更换。客户端匹配提醒说明 Claude Code 与 Claude、Codex 与 GPT 的对应关系。
- 飞书请求通知按公司、应用和图片内容复用图片标识，缓存 7 天。缓存不可用时直接上传。租户令牌按公司和应用凭据隔离，在到期前一分钟停止复用。飞书明确拒绝已缓存的图片或令牌时，分别最多重新获取一次，投递结果不确定时不自动重发。图片上传遇到 HTTP 429 或 5xx 最多重试两次。SMTP 通知附加用途、用户等审计关联。

## SMTP 发送审计

- 邮件发送记录用途、用户/操作者、通知投递、请求 ID、阶段耗时、TLS 和接受/失败/不确定状态，不保存正文、验证码、凭据或原始 SMTP 错误响应；上下文和最长 90 秒超时贯穿发送。
- 独立主库表保存每次尝试，列表脱敏邮箱并省略阶段事件，详情显示诊断时间线；支持状态、用途、收件人、用户、请求 ID、时间及测试标记筛选，仅超级管理员可读取。
- 每分钟维护超时未完成状态并按 `SMTP_AUDIT_RETENTION_DAYS` 清理，默认 90 天。

## 主要入口

- `web/src/features/data-overview/components/user-stats-dialog.tsx` 通过 `user-logs-section.tsx` 展示近期使用日志。`web/src/features/usage-logs/components/dialogs/details-dialog.tsx` 使用共享 `Dialog` 的 `forceRenderOverlay` 为嵌套的详情弹框单独渲染遮罩。
- `web/src/features/system-settings/security/audit-section.tsx` 保存模型映射展示选项，`controller/misc.go` 通过站点状态下发。`web/src/features/usage-logs/hooks/use-show-model-mapping-details.ts` 统一合并开关与超级管理员身份，`web/src/features/usage-logs/components/` 下的 `model-badge.tsx` 和 `common-log-mobile-card.tsx` 据此控制桌面与移动端展示。
- `model/log_key_filter.go` 生成候选并按历史名称匹配日志。`router/api-router.go`、`middleware/access_token_routes.go` 和 `controller/log.go` 分别接入全部与个人范围的候选查询。
- `web/src/features/usage-logs/components/log-key-name-filter.tsx` 与 `web/src/components/ui/combobox-input.tsx` 支持候选选择和自由输入。`web/src/routes/_authenticated/usage-logs/$section.tsx` 校验可恢复的密钥名称、所属用户 ID 与用户名。
- `web/src/features/usage-logs/` 下的 `api.ts`、`types.ts`、`lib/filter.ts` 与 `lib/utils.ts` 传递候选与查询参数，`components/common-logs-stats.tsx` 和 `components/usage-logs-table.tsx` 应用当前筛选及查看范围。七种界面语言均提供「API 密钥名称」标签。
- `model/log.go`、`model/log_token_stats.go`、`controller/log.go`：日志及汇总；`model/log_export.go`、`controller/log_export.go`、`service/log_export.go`：导出。
- `model/request_message.go`、`controller/request_message.go`、`service/request_message.go`：留存、批量读取与通知。
- `relay/responses_websocket.go`：在首次请求和连接复用路径中采集请求内容，每次请求在准备计费前调用留存服务。
- `model/security_audit.go`、`controller/security_audit.go`、`setting/system_setting/audit_setting.go`：异常时段与配置兼容。
- `service/request_notice.go`、`service/feishu_department.go`：公司路由、预览与通知；`common/smtp_audit.go`、`model/smtp_audit.go`、`service/system_task.go`：SMTP 审计。
- `service/feishu_notice_image.go` 缓存通知图片，`service/data_overview_provider.go` 与 `service/feishu_client.go` 处理租户令牌复用和失效。
- `web/src/features/usage-logs/`、`web/src/features/security-audit/`、`web/src/features/system-settings/security/`：页面与配置。公共提示规则见 [#039](039-user-management-table.md)。
- `web/src/features/usage-logs/components/columns/common-logs-columns.tsx` 设置桌面端模型、渠道、IP 地址和令牌列宽，`usage-logs-table.tsx` 控制渠道列的可见范围；`common-logs-columns.tsx`、`log-cost-display.tsx` 与 `common-logs-stats.tsx` 应用敏感信息掩码并控制详情弹框开关，`web/src/lib/demo-mode.ts` 的金额掩码支持传入占位符，演示模式继续使用 `*`。
- `web/src/features/usage-logs/components/log-request-transport-badge.tsx` 统一识别传输协议，并按请求体大小设置数值标签的颜色，由 `columns/common-logs-columns.tsx`、`common-log-mobile-card.tsx`、`dialogs/details-dialog.tsx` 和 `dialogs/request-log-summary.tsx` 复用；`dialogs/request-content-dialog.tsx` 将请求 ID 传给右侧运行信息，用于识别 WebSocket 后缀。
- `router/relay-router.go` 和 `controller/responses_websocket.go` 接入 `middleware/request_size.go`，通过 `constant/context_key.go` 中的上下文键传递大小，`model/log.go` 写入日志。
- `web/src/features/usage-logs/lib/request-protocol.ts` 判断客户端与入口协议是否匹配。该功能下的 `components/log-client-name.tsx` 和 `components/log-request-warning.tsx` 展示警告，按权限打开通知预览或显示提示。`lib/format.ts` 的 `isWebSocketLog` 供协议标记和通知选项共用。`types.ts` 定义通知类型、推荐客户端和请求体大小字段。
- `web/src/i18n/locales/{en,zh,zh-TW,fr,ja,ru,vi}.json` 提供七种界面语言的协议标签、请求体大小提示及「请求体过大」选项。`i18n/locales/*.yaml` 提供七种语言的通知标题、正文和建议，卡片标题使用「客户端与模型匹配通知」和「请求体过大通知」。
- `web/src/features/usage-logs/components/common-logs-filter-bar.tsx`、`web/src/features/usage-logs/components/logs-filter-toolbar.tsx`：普通日志范围切换与筛选栏布局。
- `web/src/features/usage-logs/components/dialogs/` 下的 `request-notice-button.tsx` 通过 `LogRequestNoticeButton` 让异常标签和日志详情共用通知弹框，按入口预选通知类型，并支持选择目标模型系列。`request-notice-dialog.tsx` 与 `request-notice-preview.tsx` 负责预览布局和通知正文。
