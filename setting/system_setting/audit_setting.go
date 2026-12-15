package system_setting

import "github.com/QuantumNous/new-api/setting/config"

// OffHoursAuditSetting 非工作时间审计配置
type OffHoursAuditSetting struct {
	Enabled   bool `json:"enabled"`
	StartHour int  `json:"start_hour"`
	EndHour   int  `json:"end_hour"`
}

// DefaultImageStudioDisplayHistoryLimit 是在线生图历史每用户默认展示条数。
const DefaultImageStudioDisplayHistoryLimit = 20

// DefaultImageStudioMaxHistory 是在线生图历史每用户默认存储条数。
// 保留旧名称以兼容现有调用和配置语义。
const DefaultImageStudioMaxHistory = 50

// MaxImageStudioMaxHistory 是在线生图历史保留条数的上限，防止配置成不合理的巨大值
// 导致列表查询与裁剪开销失控。
const MaxImageStudioMaxHistory = 1000

// AuditSetting 安全审计配置
type AuditSetting struct {
	OffHours OffHoursAuditSetting `json:"off_hours"`
	// ShowModelMappingDetails 仅控制使用日志模型列的详情展示。
	ShowModelMappingDetails bool `json:"show_model_mapping_details"`
	// ImageStudio 统一控制在线生图历史、API 生图自动保存及管理员审计查询。
	// 关闭时保留已有记录，不影响消费日志或计费。
	ImageStudio bool `json:"image_studio"`
	// ImageStudioDisplayHistoryLimit 是在线生图历史每用户展示的最大条数。用户从历史
	// 中移除记录只会隐藏该记录，不会删除数据库信息或对象存储中的图片。
	ImageStudioDisplayHistoryLimit int `json:"image_studio_display_history_limit"`
	// ImageStudioMaxHistory 是在线生图历史每用户存储的最大条数，超出后最旧的记录
	// 会从数据库和对象存储中永久删除。保留原 JSON 键以兼容已有配置。
	ImageStudioMaxHistory int `json:"image_studio_max_history"`
}

var auditSetting = AuditSetting{
	OffHours: OffHoursAuditSetting{
		Enabled:   true,
		StartHour: 3,
		EndHour:   7,
	},
	ShowModelMappingDetails:        true,
	ImageStudio:                    true,
	ImageStudioDisplayHistoryLimit: DefaultImageStudioDisplayHistoryLimit,
	ImageStudioMaxHistory:          DefaultImageStudioMaxHistory,
}

func init() {
	// 注册到全局配置管理器
	config.GlobalConfig.Register("audit_setting", &auditSetting)
}

// GetAuditSetting 获取安全审计配置
func GetAuditSetting() *AuditSetting {
	return &auditSetting
}

// GetImageStudioDisplayHistoryLimit 返回归一化后的在线生图历史展示条数。
func GetImageStudioDisplayHistoryLimit() int {
	limit := auditSetting.ImageStudioDisplayHistoryLimit
	if limit <= 0 {
		return DefaultImageStudioDisplayHistoryLimit
	}
	if limit > MaxImageStudioMaxHistory {
		return MaxImageStudioMaxHistory
	}
	return limit
}

// GetImageStudioMaxHistory 返回归一化后的在线生图历史存储条数：非法值回退到默认值，
// 并钳制在 [1, MaxImageStudioMaxHistory] 区间内。
func GetImageStudioMaxHistory() int {
	limit := auditSetting.ImageStudioMaxHistory
	if limit <= 0 {
		return DefaultImageStudioMaxHistory
	}
	if limit > MaxImageStudioMaxHistory {
		return MaxImageStudioMaxHistory
	}
	return limit
}
