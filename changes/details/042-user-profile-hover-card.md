# 用户资料悬停卡片与头像联系入口

**日期**: 2026-12-15

- 头像悬停展示背景图、姓名、角色、公司及非空任职资料；无背景图使用蓝色渐变，资料全空时不渲染分隔线和字段区。
- 职级、职位描述、出生日期、探亲地、民族直接读取独立字段，不解析旧 `custom_field_values`；手机号、出生日期、民族、探亲地仅超级管理员可见。
- 用户管理、个人资料页顶部、数据总览、使用日志和安全审计共用资料卡，按性别展示图标，演示模式下按入口脱敏。

## 头像联系入口

- `DINGTALK_CORP_IDS` 是以公司全名为键、钉钉企业 CorpId 为值的 JSON 对象。匹配时去除公司名称首尾空白，读取后去除 CorpId 首尾空白。服务进程首次查询非空公司名时加载一次，修改后需重启。配置为空时无映射，解析失败时记录错误并忽略整份映射。
- 用户列表、详情和数据总览部门人员按用户所属公司返回 `dingtalk_corp_id`，跨公司成本中心不改变匹配依据。仅存在于钉钉通讯录的成员按来源公司匹配。
- 启用聊天跳转的共享头像优先使用显式链接。匹配到 CorpId 时，需同时有 `dingding_id` 才能打开钉钉桌面端，缺少该身份时不跳转。未匹配到 CorpId 时，有 `open_id` 才提供飞书入口。

## 实现入口

- `.env.example`、`setting/system_setting/dingtalk.go`、`controller/user.go`、`service/data_overview_company.go`、`service/feishu_department.go` — 公司映射与人员接口。
- `web/src/features/users/components/` 下的 `gateway-user-avatar.tsx` 通过 `@semi-intl/avatar` 0.8.0 展示资料卡并生成联系入口。`user-identity-cell.tsx` 与 `shared-user-columns.tsx` 将头像和任职概览接入用户列表。
- `web/src/features/profile/components/profile-header.tsx` 在个人资料页顶部复用头像资料卡。
- `web/src/features/users/types.ts`、`web/src/features/data-overview/types.ts`、`web/src/features/usage-logs/types.ts` — 资料类型。
- `web/src/features/usage-logs/components/log-user-cell.tsx`、`web/src/features/security-audit/components/` — 日志及审计入口。
