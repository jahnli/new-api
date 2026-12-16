# API 密钥界面

**日期**: 2026-12-16

- 名称列截断显示。新建密钥默认使用用户所属分组，缺失时回退到 `default`。仅超级管理员可见分组倍率。
- 桌面列表收紧密钥、额度、分组、模型及 IP 限制列的间距，额度内容最大宽度为 144px；移动端卡片保持原有布局。
- 高级设置在新建时默认收起，编辑时默认展开。切换目标会重置展开状态。

## 快速导入

- 密钥列表可将当前密钥和模型配置导入 CC Switch（默认 Claude）或 Magpie（默认 Codex）。两者均支持 Claude、Codex、Gemini 和 DeepSeek。配置名称去除首尾空白后不能为空。切换应用会恢复默认名称和协议，并清空模型选择。
- 仅选择 DeepSeek 时显示「API 协议」。默认 OpenAI Responses，也可选 OpenAI Chat Completions 或 Anthropic Messages。两种 OpenAI 协议使用 `/v1`，Anthropic Messages 使用网关根路径。
- 网关地址优先取 `server_address`，留空时使用当前页面的 Origin。Magpie 的所有配置及 CC Switch 的 DeepSeek 配置仅接受不含凭据、查询参数或片段的 HTTP/HTTPS 地址。生成端点前去除末尾斜杠及末级 `/v1` 或 `/v1beta`，保留部署子路径。地址无效时提示并停止导入。
- CC Switch 必须选择主模型，候选项来自用户可用模型列表。DeepSeek 使用 `app=dsh`，按协议传入 `apiFormat` 值 `openai_responses`、`openai_chat` 或 `anthropic`。其他应用沿用配置地址，Codex 追加 `/v1`。
- Magpie 的配置名称最多 80 个字符。弹框用当前密钥请求 `/v1/models`，按密钥分组和模型限制展示候选，过滤空 ID 和含逗号的 ID。模型列表加载失败时可手动重试，只有选中列表内的模型且站点状态加载结束后才能导入。
- Magpie 按网关根地址（含部署子路径）和密钥 ID 生成配置 ID。DeepSeek 另加 `-dsh` 后缀，按协议使用 `responses`、`chat` 或 `anthropic` 参数。导入后还需在 Magpie 中为 DeepSeek 选用该模型。Codex 使用 `/v1`，Claude 使用网关根路径，Gemini 使用 `/v1beta`。

## 实现入口

- `web/src/features/keys/components/api-keys-columns.tsx`、`web/src/features/keys/components/api-keys-mutate-drawer.tsx` 负责列表列定义和密钥编辑表单。
- `web/src/features/keys/components/api-key-quota-cell.tsx` 负责额度内容、进度条及详情浮层，按表格或卡片布局设置内容宽度。
- `web/src/features/keys/components/api-keys-cells.tsx`、`web/src/features/keys/components/api-keys-dialogs.tsx` 负责快速导入菜单和弹窗切换。
- `web/src/features/keys/components/dialogs/` 下的 `cc-switch-dialog.tsx` 和 `magpie-dialog.tsx` 负责应用、名称和模型选择，共用 `harness-protocol-field.tsx` 选择 DeepSeek 协议。
- `web/src/features/keys/lib/provider-import.ts` 定义协议、默认值和网关地址处理规则。
- `web/src/features/keys/lib/cc-switch-import.ts`、`web/src/features/keys/lib/magpie-import.ts` 分别构建两种客户端的导入链接。
