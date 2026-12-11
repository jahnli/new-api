# 在线生图与图片审计

**日期**: 2026-12-11

## 生成与编辑

- 在线生图提供生成、参考图编辑、提示词预设、预览下载、收藏和历史恢复，通过 `/pg/images/generations`、`/pg/images/edits` 及 `/pg/v1beta/models/{model}:generateContent` 复用 Playground 中继、模型分发及真实计费日志。
- 模型适配器分别管理 GPT Image、Seedream、Gemini Image 的默认参数、能力、归一化、校验和请求构造；优先选择 gpt-image-2，切换模型族可恢复各自配置，生成使用启动快照并锁定模型与参数。
- GPT Image 按明确型号控制尺寸、品质、背景、压缩、输入保真度、复杂度、流式和输出格式。批次最多 10 张，SVG 限单张；参考图最多 16 张，每张为小于 50 MB 的 PNG/JPEG/WebP，提示词上限 32000 字符，静态自定义尺寸按型号校验。
- 支持适用型号的流式中间预览和 GIF/SVG。GIF 仅自动或自定义尺寸，自定义宽高为正整数且为 16 的倍数，不套用静态图像素预算；帧数 2–16、时长 20–2000 毫秒，不支持流式和压缩，最终组合由上游判定。SVG 只在当前会话展示和下载，不写历史。
- 图片数量在模型与分组之后统一展示，支持输入和加减，按模型限制归一化；GPT Image 的 SVG 仍限单张。多图并发发送单图请求，GPT Image 与 Seedream 每次使用 `n: 1`，Gemini 数量仅控制工作室请求次数，不发送 `n`。逐张更新预览、成功或失败占位；结果按原始序号排列，重试沿用原位。单图耗时不含保存，批次耗时取最长请求。
- 成功结果立即展示，历史保存串行排队；保存失败保留结果并提示，生成完成后仍等待保存队列。生成中可停止，保存中显示独立状态，忙碌期间禁用配置及重置。
- 页面仅提供参考图编辑，不提供蒙版或标注图层入口及载荷；该界面边界不代表删除原生 API 的相关协议能力。

## Gemini Nano Banana 3

- 精确识别 `gemini-nano-banana-3`（忽略大小写），生成与参考图编辑均使用同步 `generateContent`，前端超时为 600 秒。入口要求浏览器登录并检查请求来源，查询参数 `group` 按用户可用分组校验；模型从路径提取，Playground 路径归一化为 `/v1beta/`。
- 默认数量 1、尺寸 1K、比例自动、背景 AUTO、思考等级 MEDIUM。尺寸菜单合并档位、像素标签及比例，提供常用 1K/2K/4K 组合和 8K 的 1:1、16:9、9:16 三项；历史配置中的其他有效组合仍能显示。请求发送 `imageSize` 与非自动的 `aspectRatio`，像素标签不代表已验证的实际输出尺寸。
- 仅使用预设档位与比例，不提供任意像素宽高。恢复历史配置时，旧 `custom` 或其他无效尺寸回退为 1K，不再携带自定义宽高；后端拒绝非预设尺寸及比例。背景可选 AUTO/OPAQUE/TRANSPARENT，思考等级可选 MINIMAL/MEDIUM/HIGH。
- 工作室每批最多发起 8 次独立请求；编辑需 1–14 张 PNG/JPEG/WebP/HEIC/HEIF 参考图，以 Base64 内联发送，完整请求须小于 20,000,000 字节。后端同时限制请求大小和参考图数，拒绝嵌套批请求、`candidateCount` 及 `maxOutputTokens`。
- 响应兼容驼峰/下划线图片字段，提取 PNG/JPEG/WebP 内联图片及 HTTP/HTTPS 文件链接，跳过思考部分；没有结构化图片时，从文本 Markdown 中提取并去重 Base64 图片，兼容转义括号，避免将含图片的 STOP 响应误判为无图。无图时显示结束原因及最多 500 字符的说明，隐藏说明中的 Base64 内容。
- 渠道需保留原生 Gemini 图片参数。当前 Gemini 转 OpenAI Chat Completions 的转换未传递 `imageConfig`，OpenAI 兼容渠道仍可能忽略所选尺寸和比例；本次未修复该转换，也未验证各档位的实际出图尺寸。

## 图片预览

- 在线生图结果与图片审计共用预览组件，直接根据原图固有宽高设置显示尺寸，取消先适应窗口再用 CSS `scale()` 二次缩放；全屏弹层移除居中平移和缩放动画。
- 默认适应可用窗口且不主动放大小图，窗口尺寸变化时自动重新适配；百分比显示相对原图的真实比例，点击比例按钮切换到 100% 原始尺寸。
- 支持按钮及滚轮缩放，最大为原图的 300%，最小为 10% 或更小的整图适配比例；放大超出窗口后可拖动或通过滚动条查看局部。旋转时按实际方向计算显示范围，切换图片或重置时恢复整图适配并清除旋转。
- 比例数字随界面语言格式化，“查看原始尺寸”提示覆盖全部七种语言。整图缩小到窗口时仍会减少可见细节，100% 用于查看原始尺寸下的文字和局部。

## 保存与审计

- `audit_setting.image_studio` 是在线生图保存、现有原生 API 自动归档及图片审计的唯一开关，默认开启，仅超级管理员可修改；归档只覆盖已有响应采集链路，不代表所有提供商、流式或异步接口均支持。
- 文件使用 `IMAGE_STUDIO_S3_DSN` 配置 S3 兼容存储，校验凭据及 Bucket，特殊字符需百分号编码，对象写入 image 目录。历史元数据在数据库，消费日志及扣费独立于保存开关。
- 关闭开关跳过新建及追加图片并返回 `persisted: false`；前端仍临时预览、下载和重试，但不进历史、不更新收藏或用量，刷新后不能恢复，再开启不自动补录。保存中关闭时清理本次已写对象，已有记录保留且仍可查看。
- 展示与存储上限独立，默认分别 20、50，最高 1000；保留 `image_studio_max_history` 作为存储配置键。移除/清空只隐藏，保存后的存储裁剪才永久删除最旧记录及对象，隐藏记录仍计入存储数量。
- 原生 API 成功响应可异步提取 URL/base64 保存，跳过 Playground 重复记录，失败清理已存文件；保存原始 User-Agent，与日志同源。
- 图片审计仅超级管理员可查询，支持日期、用户、图片预览下载和完整请求/参数详情；默认本月、每页 10 条。关闭时隐藏分类、直接访问回退常规审计，服务端拒绝审计查询。实际渠道与列规则见 [#068](068-image-audit-channel-column.md)。

## 主要入口

- `controller/playground.go`、`router/relay-router.go`、`middleware/distributor.go`、`common/gin.go`、`relay/common/relay_info.go`：图片中继入口、分组选择及 Gemini 路径归一化。
- `web/src/features/image-studio/`：模型参数、请求与流解析、并发生成、结果和历史。
- `web/src/features/image-studio/lib/model-params/gemini-image/`、`web/src/features/image-studio/api.ts`、`web/src/features/image-studio/components/params-panel.tsx`：Gemini 独立配置、响应图片提取及公共数量控件。
- `web/src/components/image-preview-dialog/image-preview-dialog.tsx`、`web/src/i18n/locales/{en,zh,zh-TW,fr,ja,ru,vi}.json`：生图与审计共用的原图缩放、拖动和多语言提示。
- `relay/helper/valid_request.go`、`relay/channel/openai/adaptor.go`、`relaykit/dto/openai_image.go`：帧参数及 multipart 协议校验/转发，保留可选字段显式值。
- `model/image_studio.go`、`controller/image_studio_storage.go`、`controller/image_studio_relay_hook.go`、`relay/image_studio_hook.go`：记录、存储、隐藏与自动归档。
- `setting/system_setting/audit_setting.go`、`web/src/features/security-audit/`：配置和审计。

原记录未完成真实生图联调、S3 行为及三库实库验证；这里记录代码行为和限制，不据此宣称提供商能力已联调通过。

## 本次预览改动的基线与验证

- 已集成上游基线为 `6e40d9a639ff048ac4e0ac6634b724a8c16215cb`，其中没有该在线生图功能及共享预览组件；本次行为合并到现有本地定制条目 #058。
- 在 `web/` 执行 `node node_modules/@typescript/native-preview/bin/tsgo -b`，类型检查通过；项目的 `bun run typecheck` 因当前 Bun 缺少 `check` 命令未能执行，使用上述编译器完成检查。
- 在 `web/` 执行 `node node_modules/oxlint/bin/oxlint -c .oxlintrc.json src/components/image-preview-dialog/image-preview-dialog.tsx`，检查通过；`bun x oxfmt --check src/components/image-preview-dialog/image-preview-dialog.tsx` 格式检查通过，七种语言文件的格式检查也通过。
- `bun run i18n:sync` 完成，新增提示在全部七种语言中均有对应翻译；`bun run build` 生产构建通过。未运行测试，浏览器实际显示效果尚未核验。

## Gemini 接入改动的验证

- 已集成上游基线仍为 `6e40d9a639ff048ac4e0ac6634b724a8c16215cb`；该基线没有 `web/src/features/image-studio/`，本次接入合并到 #058，不另建条目。
- 在 `web/` 执行 `bun x tsgo -b`、`bun x oxlint -c .oxlintrc.json src/features/image-studio/lib/model-params/gemini-image src/features/image-studio/lib/model-params/index.ts`，均通过；`bun x oxfmt --write src/features/image-studio/lib/model-params/gemini-image src/features/image-studio/lib/model-params/index.ts` 完成格式化，`bun run build` 生产构建通过。
- 根目录执行 `gofmt -w controller/playground.go`、`go build ./controller` 和 `git diff --check`，均完成且无错误。未运行测试，未部署；上述检查不证明上游生图参数或尺寸已经联调通过。
