# 模型管理说明列

**日期**: 2026-12-05

## 当前行为

- 模型管理桌面列表默认显示说明列，位于广场状态之后、渠道与分组之前；移动端仍隐藏该列。已有列显隐偏好优先于默认值，不强制重置用户选择。
- 说明列宽为 220px，单元格内容最多占 200px，单行溢出时显示省略号；空白说明显示 `-`。模型列宽调整为 260px、最小 220px，标签列宽为 90px。
- 说明被截断时，复用 `TextTooltip` 展示完整内容并保留换行；悬浮内容中的有效 HTTP/HTTPS 网址通过 `LinkifiedText` 转为可点击链接，继承文字颜色、无下划线，在新标签页打开。
- 点击说明单元格仍打开原有说明弹框；本次不改变该弹框的纯文本内容、模型资料保存或访问权限。

## 涉及文件

- `web/src/features/models/components/models-columns.tsx`：说明列位置及模型、标签、说明列宽。
- `web/src/features/models/components/models-table.tsx`：默认列显隐配置。
- `web/src/features/models/components/description-cell.tsx`：空白回退、截断、悬浮全文及说明弹框入口。
- `web/src/components/linkified-text.tsx`：与模型广场共用的纯文本网址识别，详见 [055 的描述与链接](055-pricing-square.md#描述与链接)。
