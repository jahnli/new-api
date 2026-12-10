# AI 资产平台外链

**日期**: 2026-12-10

## 当前行为

- 顶部导航末尾新增“AI 资产平台”，文档入口显示时位于其后；固定指向 `https://ai-asset.semi-tech.com/`，在新标签页打开，沿用现有外链的 `noopener noreferrer` 属性。
- 网关不为该入口设置登录或角色限制，也不受文档导航开关控制；外部平台的访问要求由目标平台决定。
- 控制台顶部导航和公共页导航的桌面、移动菜单渲染分支均支持该入口右侧的小号外链箭头；保留原有文字样式，图标仅作装饰。`showExternalIcon` 为可选属性，本次仅对该入口启用。
- 导航名称使用 `AI Asset Platform` 翻译键，覆盖 en、zh、zh-TW、fr、ja、ru、vi 七种语言。

## 实现入口

- `web/src/hooks/use-top-nav-links.ts`：统一导航入口、目标地址与图标开关。
- `web/src/components/layout/types.ts`：导航项的可选图标属性。
- `web/src/components/layout/components/top-nav.tsx`：控制台导航的外链图标。
- `web/src/components/layout/components/public-header.tsx`：公共页桌面与移动导航的外链图标。
- `web/src/i18n/locales/{en,zh,zh-TW,fr,ja,ru,vi}.json`：导航名称翻译。

## 基线与验证

- 已集成上游基线为 `6e40d9a639ff048ac4e0ac6634b724a8c16215cb`；其统一导航中没有该平台入口，本条记录本地新增能力。
- 在 `web/` 执行 `.\node_modules\@typescript\native-preview-win32-x64\lib\tsgo.exe -b`，类型检查通过。
- 在 `web/` 执行 `bunx --no-install oxlint -c .oxlintrc.json src/hooks/use-top-nav-links.ts src/components/layout/types.ts src/components/layout/components/top-nav.tsx src/components/layout/components/public-header.tsx`，检查通过。
- 对上述四个文件执行 `bunx --no-install oxfmt --check`，格式检查通过；`bun run build` 生产构建通过。
