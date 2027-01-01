package model

import (
	"context"
	"errors"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/types"

	"github.com/gin-gonic/gin"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func applyExplicitLogTextFilter(tx *gorm.DB, column string, value string) (*gorm.DB, error) {
	// Comma-separated model filters match any entry, retaining each entry's
	// existing contains or explicit wildcard semantics.
	var conditions []clause.Expression
	for entry := range strings.SplitSeq(value, ",") {
		entry = strings.TrimSpace(entry)
		if entry == "" {
			continue
		}
		var condition, pattern string
		var err error
		if strings.Contains(entry, "%") {
			condition, pattern, err = buildLogLikeCondition(column, entry, common.DatabaseType(tx.Dialector.Name()))
		} else {
			condition, pattern, err = buildLogContainsCondition(column, entry, common.DatabaseType(tx.Dialector.Name()))
		}
		if err != nil {
			return nil, err
		}
		conditions = append(conditions, clause.Expr{SQL: condition, Vars: []any{pattern}})
	}
	if len(conditions) == 0 {
		return tx, nil
	}
	return tx.Where(clause.Or(conditions...)), nil
}

// resolveChannelIDs accepts either a channel ID or part of a channel name.
// Numeric values match only channel IDs, never channel names.
// Channel metadata lives in the main database, while logs may use a separate
// database, so the matching IDs are resolved before filtering the log query.
func resolveChannelIDs(value string) ([]int, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil, nil
	}

	channelIDs := make([]int, 0)
	seenChannelIDs := make(map[int]struct{})
	addChannelID := func(channelID int) {
		if channelID <= 0 {
			return
		}
		if _, exists := seenChannelIDs[channelID]; exists {
			return
		}
		seenChannelIDs[channelID] = struct{}{}
		channelIDs = append(channelIDs, channelID)
	}

	if channelID, err := strconv.Atoi(value); err == nil {
		addChannelID(channelID)
		return channelIDs, nil
	}

	namePattern, err := sanitizeContainsLikePattern(value, common.MainDatabaseType())
	if err != nil {
		return nil, err
	}

	var namedChannelIDs []int
	if err = DB.Table("channels").Where(
		"LOWER(name) LIKE LOWER(?) ESCAPE '!'",
		namePattern,
	).Pluck("id", &namedChannelIDs).Error; err != nil {
		return nil, err
	}
	for _, channelID := range namedChannelIDs {
		addChannelID(channelID)
	}

	return channelIDs, nil
}

func applyChannelFilter(tx *gorm.DB, column string, value string) (*gorm.DB, error) {
	if strings.TrimSpace(value) == "" {
		return tx, nil
	}
	channelIDs, err := resolveChannelIDs(value)
	if err != nil {
		return nil, err
	}
	if len(channelIDs) == 0 {
		return tx.Where("1 = 0"), nil
	}
	return tx.Where(column+" IN ?", channelIDs), nil
}

func applyLogUserKeywordFilter(tx *gorm.DB, keyword string, logUsernameColumn string) (*gorm.DB, error) {
	keyword = strings.TrimSpace(keyword)
	if keyword == "" {
		return tx, nil
	}

	logCondition, logPattern, err := buildLogContainsCondition(logUsernameColumn, keyword, common.DatabaseType(tx.Dialector.Name()))
	if err != nil {
		return nil, err
	}

	userCondition, userPattern, err := buildLogContainsCondition("username", keyword, common.MainDatabaseType())
	if err != nil {
		return nil, err
	}
	displayNameCondition, displayNamePattern, err := buildLogContainsCondition("display_name", keyword, common.MainDatabaseType())
	if err != nil {
		return nil, err
	}

	var matchedUsers []struct {
		Id       int    `gorm:"column:id"`
		Username string `gorm:"column:username"`
	}
	if err = DB.Table("users").Select("id, username").Where(
		"("+userCondition+") OR ("+displayNameCondition+")",
		userPattern,
		displayNamePattern,
	).Find(&matchedUsers).Error; err != nil {
		return nil, err
	}

	matchedUserIds := make([]int, 0, len(matchedUsers))
	matchedUsernames := make([]string, 0, len(matchedUsers))
	for _, matchedUser := range matchedUsers {
		if matchedUser.Id != 0 {
			matchedUserIds = append(matchedUserIds, matchedUser.Id)
		}
		if matchedUser.Username != "" {
			matchedUsernames = append(matchedUsernames, matchedUser.Username)
		}
	}

	if len(matchedUserIds) == 0 && len(matchedUsernames) == 0 {
		return tx.Where(logCondition, logPattern), nil
	}

	return tx.Where(
		"("+logCondition+") OR logs.user_id IN ? OR "+logUsernameColumn+" IN ?",
		logPattern,
		matchedUserIds,
		matchedUsernames,
	), nil
}

func applyLogUserCategoryFilter(tx *gorm.DB, category string) (*gorm.DB, error) {
	category = strings.TrimSpace(category)
	if category == "" {
		return tx, nil
	}

	var matchedUserIds []int
	if strings.HasPrefix(category, "role:") {
		role, err := strconv.Atoi(strings.TrimPrefix(category, "role:"))
		if err != nil {
			return tx.Where("1 = 0"), nil
		}
		if err = DB.Table("users").Where("role = ?", role).Pluck("id", &matchedUserIds).Error; err != nil {
			return nil, err
		}
	} else {
		gender, err := strconv.Atoi(category)
		if err != nil || (gender != 1 && gender != 2) {
			return tx.Where("1 = 0"), nil
		}
		if err = DB.Table("users").Where("gender = ?", gender).Pluck("id", &matchedUserIds).Error; err != nil {
			return nil, err
		}
	}

	if len(matchedUserIds) == 0 {
		return tx.Where("1 = 0"), nil
	}
	return tx.Where("logs.user_id IN ?", matchedUserIds), nil
}

func buildLogContainsCondition(column string, value string, databaseType common.DatabaseType) (string, string, error) {
	pattern, err := sanitizeContainsLikePattern(value, databaseType)
	if err != nil {
		return "", "", err
	}
	if databaseType == common.DatabaseTypeClickHouse {
		return column + " LIKE ?", pattern, nil
	}
	return column + " LIKE ? ESCAPE '!'", pattern, nil
}

func sanitizeContainsLikePattern(input string, databaseType common.DatabaseType) (string, error) {
	input = strings.TrimSpace(input)
	if input == "" {
		return "", nil
	}
	if databaseType == common.DatabaseTypeClickHouse {
		input = strings.ReplaceAll(input, `\`, `\\`)
		input = strings.ReplaceAll(input, `%`, `\%`)
		input = strings.ReplaceAll(input, `_`, `\_`)
		return "%" + input + "%", nil
	}
	input = strings.ReplaceAll(input, "!", "!!")
	input = strings.ReplaceAll(input, `%`, `!%`)
	input = strings.ReplaceAll(input, `_`, `!_`)
	return "%" + input + "%", nil
}

func buildLogLikeCondition(column string, value string, databaseTypes ...common.DatabaseType) (string, string, error) {
	databaseType := common.LogDatabaseType()
	if len(databaseTypes) > 0 {
		databaseType = databaseTypes[0]
	}
	if databaseType == common.DatabaseTypeClickHouse {
		pattern, err := sanitizeClickHouseLikePattern(value)
		if err != nil {
			return "", "", err
		}
		return column + " LIKE ?", pattern, nil
	}

	pattern, err := sanitizeLikePattern(value)
	if err != nil {
		return "", "", err
	}
	return column + " LIKE ? ESCAPE '!'", pattern, nil
}

func sanitizeClickHouseLikePattern(input string) (string, error) {
	input = strings.ReplaceAll(input, `\`, `\\`)
	input = strings.ReplaceAll(input, `_`, `\_`)

	if err := validateLikePattern(input); err != nil {
		return "", err
	}
	return input, nil
}

type Log struct {
	Id                int    `json:"id" gorm:"index:idx_created_at_id,priority:2;index:idx_user_id_id,priority:2"`
	UserId            int    `json:"user_id" gorm:"index;index:idx_user_id_id,priority:1"`
	CreatedAt         int64  `json:"created_at" gorm:"bigint;index:idx_created_at_id,priority:1;index:idx_created_at_type"`
	Type              int    `json:"type" gorm:"index:idx_created_at_type"`
	Content           string `json:"content"`
	Username          string `json:"username" gorm:"index;index:index_username_model_name,priority:2;default:''"`
	TokenName         string `json:"token_name" gorm:"index;default:''"`
	ModelName         string `json:"model_name" gorm:"index;index:index_username_model_name,priority:1;default:''"`
	Quota             int    `json:"quota" gorm:"default:0"`
	PromptTokens      int    `json:"prompt_tokens" gorm:"default:0"`
	CompletionTokens  int    `json:"completion_tokens" gorm:"default:0"`
	UseTime           int    `json:"use_time" gorm:"default:0"`
	IsStream          bool   `json:"is_stream"`
	ChannelId         int    `json:"channel" gorm:"index"`
	ChannelName       string `json:"channel_name" gorm:"->"`
	DisplayName       string `json:"display_name" gorm:"->"`
	AvatarUrl         string `json:"avatar_url" gorm:"->"`
	OpenId            string `json:"open_id" gorm:"->"`
	Gender            int    `json:"gender" gorm:"->"`
	TokenId           int    `json:"token_id" gorm:"default:0;index"`
	Group             string `json:"group" gorm:"index"`
	Ip                string `json:"ip" gorm:"index;default:''"`
	RequestId         string `json:"request_id,omitempty" gorm:"type:varchar(64);index:idx_logs_request_id;default:''"`
	UpstreamRequestId string `json:"upstream_request_id,omitempty" gorm:"type:varchar(128);index:idx_logs_upstream_request_id;default:''"`
	Other             string `json:"other"`
}

// don't use iota, avoid change log type value
const (
	LogTypeUnknown = 0
	LogTypeTopup   = 1
	LogTypeConsume = 2
	LogTypeManage  = 3
	LogTypeSystem  = 4
	LogTypeError   = 5
	LogTypeRefund  = 6
	LogTypeLogin   = 7
)

func ensureLogRequestId(log *Log) {
	if log != nil && log.RequestId == "" {
		log.RequestId = common.NewRequestId()
	}
}

func createLog(log *Log) error {
	ensureLogRequestId(log)
	return LOG_DB.Create(log).Error
}

func clickHouseLogOrder(prefix string) string {
	return prefix + "created_at desc, " + prefix + "request_id desc"
}

func assignDisplayLogIds(logs []*Log, startIdx int) {
	for i := range logs {
		logs[i].Id = startIdx + i + 1
	}
}

func formatUserLogs(logs []*Log, startIdx int) {
	for i := range logs {
		logs[i].ChannelName = ""
		logs[i].formatForViewer(logOtherVisibilityUser)
	}
	assignDisplayLogIds(logs, startIdx)
}

// FormatAdminLogs removes root-only diagnostics while retaining operational
// admin_info. Root callers must not pass their results through this formatter.
func FormatAdminLogs(logs []*Log) {
	for i := range logs {
		logs[i].formatForViewer(logOtherVisibilityAdmin)
	}
}

// FormatRootLogs normalizes legacy metadata into the current scoped shape
// without removing root-only diagnostics.
func FormatRootLogs(logs []*Log) {
	for i := range logs {
		logs[i].formatForViewer(logOtherVisibilityRoot)
	}
}

func (log *Log) formatForViewer(visibility logOtherVisibility) {
	if log.Type == LogTypeError || log.Type == LogTypeRefund {
		log.Content = common.PublicErrorText(log.Content)
	}
	log.Other = common.PublicErrorFieldsJSON(formatLogOtherJSON(log.Other, visibility))
}

func GetLogByTokenId(tokenId int) (logs []*Log, err error) {
	order := "id desc"
	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		order = clickHouseLogOrder("")
	}
	err = LOG_DB.Model(&Log{}).Where("token_id = ?", tokenId).Order(order).Limit(common.MaxRecentItems).Find(&logs).Error
	formatUserLogs(logs, 0)
	return logs, err
}

func RecordLog(userId int, logType int, content *common.Message) {
	if logType == LogTypeConsume && !common.LogConsumeEnabled {
		return
	}
	username, _ := GetUsernameById(userId, false)
	other := NewLogOther()
	log := &Log{
		UserId:    userId,
		Username:  username,
		CreatedAt: common.GetTimestamp(),
		Type:      logType,
		Content:   other.setContent([]*common.Message{content}),
		Other:     other.JSONString(),
	}
	err := createLog(log)
	if err != nil {
		common.SysLog(common.LogText("failed to record log: %s", err.Error()))
	}
}

// RecordLogWithAdminInfo stores operator metadata under other.admin_info and
// an optional, user-visible operation descriptor under other.op for localization.
func RecordLogWithAdminInfo(userId int, logType int, content string, adminInfo *AuditAdminInfo, operation *AuditOperation, request ...*gin.Context) {
	if logType == LogTypeConsume && !common.LogConsumeEnabled {
		return
	}
	username, _ := GetUsernameById(userId, false)
	log := &Log{
		UserId:    userId,
		Username:  username,
		CreatedAt: common.GetTimestamp(),
		Type:      logType,
		Content:   content,
	}
	if logType == LogTypeManage {
		var c *gin.Context
		if len(request) > 0 {
			c = request[0]
		}
		actorRole := 0
		if c != nil {
			actorRole = c.GetInt("role")
		}
		RecordAuditLog(c, AuditLog{UserId: userId, Username: username, ActorRole: actorRole, Category: AuditCategoryOperation, Content: content, Other: AuditOther{AdminInfo: adminInfo, Op: operation}, Success: true})
		return
	}
	if len(request) > 0 && request[0] != nil {
		log.RequestId = request[0].GetString(common.RequestIdKey)
	}
	if adminInfo != nil || operation != nil {
		data, err := common.Marshal(AuditOther{AdminInfo: adminInfo, Op: operation})
		if err != nil {
			common.SysError(common.LogText("failed to encode log admin info: %s", err.Error()))
			return
		}
		log.Other = string(data)
	}
	if err := createLog(log); err != nil {
		common.SysLog(common.LogText("failed to record log: %s", err.Error()))
	}
}

// RecordLoginLog writes new login events to the independent audit table.
// username 由调用方传入（登录流程已持有用户对象），避免额外的数据库查询。
// content 为英文兜底文本（用于导出）；action+params 供前端本地化渲染。
// other 包含 login_method 等结构化信息；User-Agent 统一写入审计表顶层字段。
func RecordLoginLog(userId, actorRole int, username string, content string, ip string, action string, params map[string]any, other AuditOther, request ...*gin.Context) {
	other.Op = &AuditOperation{Action: action, Params: params}
	var c *gin.Context
	if len(request) > 0 {
		c = request[0]
	}
	RecordAuditLog(c, AuditLog{UserId: userId, Username: username, ActorRole: actorRole, Category: AuditCategoryLogin, Action: action, Content: content, Ip: ip, Other: other, Success: true})
}

// RecordOperationAuditLog writes new operation/security events to the audit table.
// logUserId 为日志归属者，管理审计日志应归属实际操作者；目标资源/用户放入
// action params。username 内部按 logUserId 查询。content 为英文兜底文本（供导出使用）。
// action+params 写入 Other.op，供前端本地化渲染（普通用户可见，不含敏感信息）。
// adminInfo 存放操作者身份（写入 Other.admin_info，普通用户查询时剥离）；
// auditInfo 存放路由/方法/结果等中间件兜底信息（写入 Other.audit_info，普通用户查询时剥离）。
// 分类按操作者身份推导；需要独立分类的操作使用 RecordCategoryAuditLog。
func RecordOperationAuditLog(logUserId, actorRole int, content string, ip string, action string, params map[string]any, adminInfo *AuditAdminInfo, auditInfo *AuditRequestInfo, request ...*gin.Context) {
	category := AuditCategoryOperation
	if adminInfo == nil {
		category = AuditCategorySecurity
	}
	RecordCategoryAuditLog(category, logUserId, actorRole, content, ip, action, params, adminInfo, auditInfo, request...)
}

// RecordCategoryAuditLog 与 RecordOperationAuditLog 参数一致，但由调用方显式指定
// category，用于拥有独立分类的操作（例如额度调整与订阅额度变更）。
func RecordCategoryAuditLog(category string, logUserId, actorRole int, content string, ip string, action string, params map[string]any, adminInfo *AuditAdminInfo, auditInfo *AuditRequestInfo, request ...*gin.Context) {
	username, _ := GetUsernameById(logUserId, false)
	other := AuditOther{
		Op:        &AuditOperation{Action: action, Params: params},
		AdminInfo: adminInfo,
		AuditInfo: auditInfo,
	}
	var c *gin.Context
	if len(request) > 0 {
		c = request[0]
	}
	status, success := 200, true
	if auditInfo != nil {
		status = auditInfo.Status
		success = auditInfo.Success
	}
	RecordAuditLog(c, AuditLog{UserId: logUserId, Username: username, ActorRole: actorRole, Category: category, Action: action, Content: content, Ip: ip, Status: status, Success: success, Other: other})
}

func RecordTopupLog(userId int, content *common.Message, callerIp string, paymentMethod string, callbackPaymentMethod string) {
	username, _ := GetUsernameById(userId, false)
	other := NewLogOther()
	other.MergeAdmin(map[string]any{
		"server_ip":               common.GetIp(),
		"node_name":               common.NodeName,
		"caller_ip":               callerIp,
		"payment_method":          paymentMethod,
		"callback_payment_method": callbackPaymentMethod,
		"version":                 common.Version,
	})
	log := &Log{
		UserId:    userId,
		Username:  username,
		CreatedAt: common.GetTimestamp(),
		Type:      LogTypeTopup,
		Content:   other.setContent([]*common.Message{content}),
		Ip:        callerIp,
		Other:     other.JSONString(),
	}
	err := createLog(log)
	if err != nil {
		common.SysLog(common.LogText("failed to record topup log: %s", err.Error()))
	}
}

func requestLogOtherJSON(c *gin.Context, other *LogOther) string {
	if size, ok := common.GetContextKeyType[int64](c, constant.ContextKeyRequestSize); ok {
		if other == nil {
			other = NewLogOther()
		}
		other.SetPublic("request_size", size)
	}
	return other.JSONString()
}

func RecordErrorLog(c *gin.Context, userId int, channelId int, modelName string, tokenName string, content string, tokenId int, useTimeSeconds int,
	isStream bool, group string, other *LogOther) {
	logger.LogInfo(c, common.LogText("record error log: userId=%d, channelId=%d, modelName=%s, tokenName=%s, content=%s", userId, channelId, modelName, tokenName, common.LocalLogPreview(content)))
	username := c.GetString("username")
	requestId := c.GetString(common.RequestIdKey)
	upstreamRequestId := c.GetString(common.UpstreamRequestIdKey)
	otherStr := requestLogOtherJSON(c, other)
	// 判断是否需要记录 IP
	needRecordIp := false
	if settingMap, err := GetUserSetting(userId, false); err == nil {
		if settingMap.RecordIpLog {
			needRecordIp = true
		}
	}
	log := &Log{
		UserId:           userId,
		Username:         username,
		CreatedAt:        common.GetTimestamp(),
		Type:             LogTypeError,
		Content:          content,
		PromptTokens:     0,
		CompletionTokens: 0,
		TokenName:        tokenName,
		ModelName:        modelName,
		Quota:            0,
		ChannelId:        channelId,
		TokenId:          tokenId,
		UseTime:          useTimeSeconds,
		IsStream:         isStream,
		Group:            group,
		Ip: func() string {
			if needRecordIp {
				return c.ClientIP()
			}
			return ""
		}(),
		RequestId:         requestId,
		UpstreamRequestId: upstreamRequestId,
		Other:             otherStr,
	}
	err := createLog(log)
	if err != nil {
		logger.LogError(c, common.LogText("failed to record log: %s", err.Error()))
	}
}

type RecordConsumeLogParams struct {
	ChannelId        int               `json:"channel_id"`
	PromptTokens     int               `json:"prompt_tokens"`
	CompletionTokens int               `json:"completion_tokens"`
	ModelName        string            `json:"model_name"`
	TokenName        string            `json:"token_name"`
	Quota            int               `json:"quota"`
	Content          []*common.Message `json:"content"`
	TokenId          int               `json:"token_id"`
	UseTimeSeconds   int               `json:"use_time_seconds"`
	IsStream         bool              `json:"is_stream"`
	Group            string            `json:"group"`
	Other            *LogOther         `json:"other"`

	// 非缓存输入 / 非缓存输出 / 缓存读取 / 缓存写入 token 数（用于数据看板 quota_data）
	UncachedInputTokens  int `json:"uncached_input_tokens"`
	UncachedOutputTokens int `json:"uncached_output_tokens"`
	CacheReadTokens      int `json:"cache_read_tokens"`
	CacheWriteTokens     int `json:"cache_write_tokens"`
	// Analytics only. The relay knows whether the reported prompt excludes cache.
	PromptExcludesCache bool `json:"-"`
	// Audio and realtime pricing logs do not carry measured cache reads.
	AnalyticsCacheReadTokens *int `json:"-"`
}

// dashboardInputTokens normalizes the input denominator for analytics only.
// OpenAI and Gemini include cache in the prompt. Anthropic and older Claude
// conversions with split writes report ordinary input, reads and writes separately.
func dashboardInputTokens(prompt, read, written, normalized int, promptExcludesCache bool) int64 {
	if prompt < 0 || read < 0 || written < 0 {
		return 0
	}
	total := int64(prompt)
	if normalized > 0 {
		total = int64(normalized)
	} else if promptExcludesCache {
		if total > math.MaxInt64-int64(read)-int64(written) {
			return 0
		}
		total += int64(read) + int64(written)
	}
	if total < int64(read) {
		return 0
	}
	return total
}

func RecordConsumeLog(c *gin.Context, userId int, params RecordConsumeLogParams) {
	// Request plugin report hooks read what the request settled, whether or
	// not consume logs are kept.
	common.SetContextKey(c, constant.ContextKeyConsumeLog, &params)
	if !common.LogConsumeEnabled {
		return
	}
	logger.LogInfo(c, common.LogText("record consume log: userId=%d, params=%s", userId, common.GetJsonString(params)))
	username := c.GetString("username")
	requestId := c.GetString(common.RequestIdKey)
	upstreamRequestId := c.GetString(common.UpstreamRequestIdKey)
	createdAt := common.GetTimestamp()
	other := params.Other
	content := other.setContent(params.Content)
	otherStr := requestLogOtherJSON(c, other)
	// 判断是否需要记录 IP
	needRecordIp := false
	if settingMap, err := GetUserSetting(userId, false); err == nil {
		if settingMap.RecordIpLog {
			needRecordIp = true
		}
	}
	log := &Log{
		UserId:           userId,
		Username:         username,
		CreatedAt:        createdAt,
		Type:             LogTypeConsume,
		Content:          content,
		PromptTokens:     params.PromptTokens,
		CompletionTokens: params.CompletionTokens,
		TokenName:        params.TokenName,
		ModelName:        params.ModelName,
		Quota:            params.Quota,
		ChannelId:        params.ChannelId,
		TokenId:          params.TokenId,
		UseTime:          params.UseTimeSeconds,
		IsStream:         params.IsStream,
		Group:            params.Group,
		Ip: func() string {
			if needRecordIp {
				return c.ClientIP()
			}
			return ""
		}(),
		RequestId:         requestId,
		UpstreamRequestId: upstreamRequestId,
		Other:             otherStr,
	}
	err := createLog(log)
	if err != nil {
		logger.LogError(c, common.LogText("failed to record log: %s", err.Error()))
	}
	if common.DataExportEnabled {
		var metadata map[string]any
		if other != nil {
			metadata = other.public
		}
		cacheReadTokens, ok := metadata["cache_tokens"].(int)
		if !ok {
			cacheReadTokens = params.CacheReadTokens
		}
		if params.AnalyticsCacheReadTokens != nil {
			cacheReadTokens = *params.AnalyticsCacheReadTokens
		}
		normalized, _ := metadata["input_tokens_total"].(int)
		// Settlement already normalizes the write total, including the 5m/1h breakdown.
		cacheCreationTokens, ok := metadata["cache_write_tokens"].(int)
		if !ok {
			cacheCreationTokens = params.CacheWriteTokens
		}
		LogQuotaData(QuotaDataLogParams{
			UserID:               userId,
			Username:             username,
			ModelName:            params.ModelName,
			Quota:                params.Quota,
			CreatedAt:            createdAt,
			TokenUsed:            params.PromptTokens + params.CompletionTokens,
			UseGroup:             params.Group,
			TokenID:              params.TokenId,
			ChannelID:            params.ChannelId,
			NodeName:             common.NodeName,
			UncachedInputTokens:  params.UncachedInputTokens,
			UncachedOutputTokens: params.UncachedOutputTokens,
			CacheReadTokens:      int64(max(0, cacheReadTokens)),
			CacheWriteTokens:     int64(max(0, cacheCreationTokens)),
			InputTokens:          dashboardInputTokens(params.PromptTokens, cacheReadTokens, cacheCreationTokens, normalized, params.PromptExcludesCache),
		})
	}
}

type RecordTaskBillingLogParams struct {
	UserId    int
	LogType   int
	Content   []*common.Message
	ChannelId int
	ModelName string
	Quota     int
	TokenId   int
	Group     string
	Other     *LogOther
	NodeName  string // 任务发起节点；为空时回退当前节点
}

func RecordTaskBillingLog(params RecordTaskBillingLogParams) {
	if params.LogType == LogTypeConsume && !common.LogConsumeEnabled {
		return
	}
	username, _ := GetUsernameById(params.UserId, false)
	tokenName := ""
	if params.TokenId > 0 {
		if token, err := GetTokenById(params.TokenId); err == nil {
			tokenName = token.Name
		}
	}
	createdAt := common.GetTimestamp()
	other := params.Other
	log := &Log{
		UserId:    params.UserId,
		Username:  username,
		CreatedAt: createdAt,
		Type:      params.LogType,
		Content:   other.setContent(params.Content),
		TokenName: tokenName,
		ModelName: params.ModelName,
		Quota:     params.Quota,
		ChannelId: params.ChannelId,
		TokenId:   params.TokenId,
		Group:     params.Group,
		Other:     other.JSONString(),
	}
	err := createLog(log)
	if err != nil {
		common.SysLog(common.LogText("failed to record task billing log: %s", err.Error()))
	}
	if params.LogType == LogTypeConsume && common.DataExportEnabled {
		nodeName := params.NodeName
		if nodeName == "" {
			nodeName = common.NodeName
		}
		LogQuotaData(QuotaDataLogParams{
			UserID:    params.UserId,
			Username:  username,
			ModelName: params.ModelName,
			Quota:     params.Quota,
			CreatedAt: createdAt,
			UseGroup:  params.Group,
			TokenID:   params.TokenId,
			ChannelID: params.ChannelId,
			NodeName:  nodeName,
		})
	}
}

func GetAllLogs(logType int, startTimestamp int64, endTimestamp int64, modelName string, username string, tokenName string, startIdx int, num int, channel string, group string, requestId string, upstreamRequestId string, userCategory string, keyFilters ...KeyNameFilter) (logs []*Log, total int64, err error) {
	return GetLogsWithUserIDs(nil, logType, startTimestamp, endTimestamp, modelName, username, tokenName, startIdx, num, channel, group, requestId, upstreamRequestId, userCategory, keyFilters...)
}

func GetLogsByUserIds(userIDs []int, logType int, startTimestamp int64, endTimestamp int64, modelName string, username string, tokenName string, startIdx int, num int, channel int, group string, requestId string, upstreamRequestId string) (logs []*Log, total int64, err error) {
	if len(userIDs) == 0 {
		return []*Log{}, 0, nil
	}
	channelValue := ""
	if channel != 0 {
		channelValue = strconv.Itoa(channel)
	}
	return GetLogsWithUserIDs(userIDs, logType, startTimestamp, endTimestamp, modelName, username, tokenName, startIdx, num, channelValue, group, requestId, upstreamRequestId, "")
}

type logUserInfo struct {
	Id          int    `gorm:"column:id"`
	DisplayName string `gorm:"column:display_name"`
	AvatarUrl   string `gorm:"column:avatar_url"`
	OpenId      string `gorm:"column:open_id"`
	Gender      int    `gorm:"column:gender"`
}

func getLogUserInfoMap(userIds []int) (map[int]logUserInfo, error) {
	userMap := make(map[int]logUserInfo, len(userIds))
	if len(userIds) == 0 {
		return userMap, nil
	}

	var users []logUserInfo
	if err := DB.Table("users").Select("id, display_name, avatar_url, open_id, gender").Where("id IN ?", userIds).Find(&users).Error; err != nil {
		return nil, err
	}
	for _, user := range users {
		userMap[user.Id] = user
	}
	return userMap, nil
}

func fillLogUserInfo(logs []*Log) error {
	userIds := types.NewSet[int]()
	for _, log := range logs {
		if log.UserId != 0 {
			userIds.Add(log.UserId)
		}
	}
	userMap, err := getLogUserInfoMap(userIds.Items())
	if err != nil {
		return err
	}
	for _, log := range logs {
		if user, ok := userMap[log.UserId]; ok {
			log.DisplayName = user.DisplayName
			log.AvatarUrl = user.AvatarUrl
			log.OpenId = user.OpenId
			log.Gender = user.Gender
		}
	}

	return nil
}

func GetLogsWithUserIDs(userIDs []int, logType int, startTimestamp int64, endTimestamp int64, modelName string, username string, tokenName string, startIdx int, num int, channel string, group string, requestId string, upstreamRequestId string, userCategory string, keyFilters ...KeyNameFilter) (logs []*Log, total int64, err error) {
	var tx *gorm.DB
	if logType == LogTypeUnknown {
		tx = LOG_DB
	} else {
		tx = LOG_DB.Where("logs.type = ?", logType)
	}
	if len(userIDs) > 0 {
		tx = tx.Where("logs.user_id IN ?", userIDs)
	}
	if tx, err = applyLogUserCategoryFilter(tx, userCategory); err != nil {
		return nil, 0, err
	}

	if tx, err = applyExplicitLogTextFilter(tx, "logs.model_name", modelName); err != nil {
		return nil, 0, err
	}
	if tx, err = applyLogUserKeywordFilter(tx, username, "logs.username"); err != nil {
		return nil, 0, err
	}
	for _, filter := range keyFilters {
		if tx, err = filter.apply(tx); err != nil {
			return nil, 0, err
		}
	}
	if tokenName != "" {
		tx = tx.Where("logs.token_name = ?", tokenName)
	}
	if requestId != "" {
		tx = tx.Where("logs.request_id = ?", requestId)
	}
	if upstreamRequestId != "" {
		tx = tx.Where("logs.upstream_request_id = ?", upstreamRequestId)
	}
	if startTimestamp != 0 {
		tx = tx.Where("logs.created_at >= ?", startTimestamp)
	}
	if endTimestamp != 0 {
		tx = tx.Where("logs.created_at <= ?", endTimestamp)
	}
	if tx, err = applyChannelFilter(tx, "logs.channel_id", channel); err != nil {
		return nil, 0, err
	}
	if group != "" {
		tx = tx.Where("logs."+logGroupCol+" = ?", group)
	}
	err = tx.Model(&Log{}).Count(&total).Error
	if err != nil {
		return nil, 0, err
	}
	order := "logs.created_at desc, logs.id desc"
	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		order = clickHouseLogOrder("logs.")
	}
	err = tx.Order(order).Limit(num).Offset(startIdx).Find(&logs).Error
	if err != nil {
		return nil, 0, err
	}
	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		assignDisplayLogIds(logs, startIdx)
	}

	channelIds := types.NewSet[int]()
	for _, log := range logs {
		if log.ChannelId != 0 {
			channelIds.Add(log.ChannelId)
		}
	}

	if channelIds.Len() > 0 {
		var channels []struct {
			Id   int    `gorm:"column:id"`
			Name string `gorm:"column:name"`
		}
		if common.MemoryCacheEnabled {
			// Cache get channel
			for _, channelId := range channelIds.Items() {
				if cacheChannel, err := CacheGetChannel(channelId); err == nil {
					channels = append(channels, struct {
						Id   int    `gorm:"column:id"`
						Name string `gorm:"column:name"`
					}{
						Id:   channelId,
						Name: cacheChannel.Name,
					})
				}
			}
		} else {
			// Bulk query channels from DB
			if err = DB.Table("channels").Select("id, name").Where("id IN ?", channelIds.Items()).Find(&channels).Error; err != nil {
				return logs, total, err
			}
		}
		channelMap := make(map[int]string, len(channels))
		for _, channel := range channels {
			channelMap[channel.Id] = channel.Name
		}
		for i := range logs {
			logs[i].ChannelName = channelMap[logs[i].ChannelId]
		}
	}

	if err = fillLogUserInfo(logs); err != nil {
		return logs, total, err
	}

	return logs, total, err
}

const logSearchCountLimit = 10000

func GetUserLogs(userId int, logType int, startTimestamp int64, endTimestamp int64, modelName string, tokenName string, startIdx int, num int, group string, requestId string, upstreamRequestId string, userCategory string, keyFilters ...KeyNameFilter) (logs []*Log, total int64, err error) {
	var tx *gorm.DB
	if logType == LogTypeUnknown {
		tx = LOG_DB.Where("logs.user_id = ?", userId)
	} else {
		tx = LOG_DB.Where("logs.user_id = ? and logs.type = ?", userId, logType)
	}

	if tx, err = applyExplicitLogTextFilter(tx, "logs.model_name", modelName); err != nil {
		return nil, 0, err
	}
	if tx, err = applyLogUserCategoryFilter(tx, userCategory); err != nil {
		return nil, 0, err
	}
	for _, filter := range keyFilters {
		if tx, err = filter.apply(tx); err != nil {
			return nil, 0, err
		}
	}
	if tokenName != "" {
		tx = tx.Where("logs.token_name = ?", tokenName)
	}
	if requestId != "" {
		tx = tx.Where("logs.request_id = ?", requestId)
	}
	if upstreamRequestId != "" {
		tx = tx.Where("logs.upstream_request_id = ?", upstreamRequestId)
	}
	if startTimestamp != 0 {
		tx = tx.Where("logs.created_at >= ?", startTimestamp)
	}
	if endTimestamp != 0 {
		tx = tx.Where("logs.created_at <= ?", endTimestamp)
	}
	if group != "" {
		tx = tx.Where("logs."+logGroupCol+" = ?", group)
	}
	err = tx.Model(&Log{}).Limit(logSearchCountLimit).Count(&total).Error
	if err != nil {
		common.SysError(common.LogText("failed to count user logs: %s", err.Error()))
		return nil, 0, common.NewMessage("Failed to query logs")
	}
	order := "logs.id desc"
	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		order = clickHouseLogOrder("logs.")
	}
	err = tx.Order(order).Limit(num).Offset(startIdx).Find(&logs).Error
	if err != nil {
		common.SysError(common.LogText("failed to search user logs: %s", err.Error()))
		return nil, 0, common.NewMessage("Failed to query logs")
	}
	if err = fillLogUserInfo(logs); err != nil {
		common.SysError("failed to fill user log identity: " + err.Error())
		return nil, 0, errors.New("查询日志失败")
	}

	formatUserLogs(logs, startIdx)
	return logs, total, err
}

type Stat struct {
	Quota                int   `json:"quota"`
	Rpm                  int   `json:"rpm"`
	Tpm                  int   `json:"tpm"`
	TotalTokens          int64 `json:"total_tokens"`
	UncachedInputTokens  int64 `json:"uncached_input_tokens"`
	UncachedOutputTokens int64 `json:"uncached_output_tokens"`
	CacheReadTokens      int64 `json:"cache_read_tokens"`
	CacheWriteTokens     int64 `json:"cache_write_tokens"`
}

type LogStatsOptions struct {
	KeyNameFilter
	Context        context.Context
	TokenBreakdown bool
	UserID         int
}

func SumUsedQuota(logType int, startTimestamp int64, endTimestamp int64, modelName string, username string, tokenName string, channel string, group string, userCategory string, options ...LogStatsOptions) (stat Stat, err error) {
	ctx := context.Background()
	tokenBreakdown := false
	userID := 0
	var keyFilter KeyNameFilter
	if len(options) > 0 {
		if options[0].Context != nil {
			ctx = options[0].Context
		}
		tokenBreakdown = options[0].TokenBreakdown
		userID = options[0].UserID
		keyFilter = options[0].KeyNameFilter
	}
	tx := LOG_DB.WithContext(ctx).Table("logs")
	if tx, err = keyFilter.apply(tx); err != nil {
		return stat, err
	}

	if userID > 0 {
		tx = tx.Where("logs.user_id = ?", userID)
	} else if tx, err = applyLogUserKeywordFilter(tx, username, "username"); err != nil {
		return stat, err
	}
	if tx, err = applyLogUserCategoryFilter(tx, userCategory); err != nil {
		return stat, err
	}
	if tokenName != "" {
		tx = tx.Where("token_name = ?", tokenName)
	}
	if tx, err = applyExplicitLogTextFilter(tx, "model_name", modelName); err != nil {
		return stat, err
	}
	if tx, err = applyChannelFilter(tx, "channel_id", channel); err != nil {
		return stat, err
	}
	if group != "" {
		tx = tx.Where(logGroupCol+" = ?", group)
	}
	tx = tx.Where("type = ?", LogTypeConsume)

	// Resolve shared filters once, then clone before adding independent time
	// ranges: RPM/TPM always cover the last minute, not the selected interval.
	rpmTpmQuery := tx.Session(&gorm.Session{}).
		Select("count(*) rpm, COALESCE(sum(prompt_tokens), 0) + COALESCE(sum(completion_tokens), 0) tpm").
		Where("created_at >= ?", time.Now().Add(-60*time.Second).Unix())
	tx = tx.Session(&gorm.Session{})
	if startTimestamp != 0 {
		tx = tx.Where("created_at >= ?", startTimestamp)
	}
	if endTimestamp != 0 {
		tx = tx.Where("created_at <= ?", endTimestamp)
	}

	namedKeys := keyFilter.KeyName != "" || strings.TrimSpace(keyFilter.KeyKeyword) != ""
	if namedKeys {
		// Hourly quota_data has no historical key names. Stream only matching usage rows.
		stat, err = sumNamedLogUsage(tx, tokenBreakdown)
	} else {
		err = tx.Select("COALESCE(sum(quota), 0) quota").Scan(&stat).Error
	}
	if err != nil {
		common.SysError(common.LogText("failed to query log stat: %s", err.Error()))
		return stat, common.NewMessage("Failed to query statistics")
	}
	var rateStat struct {
		Rpm int
		Tpm int
	}
	if err := rpmTpmQuery.Scan(&rateStat).Error; err != nil {
		common.SysError(common.LogText("failed to query rpm/tpm stat: %s", err.Error()))
		return stat, common.NewMessage("Failed to query statistics")
	}
	stat.Rpm = rateStat.Rpm
	stat.Tpm = rateStat.Tpm
	if namedKeys {
		return stat, nil
	}
	tokens, err := sumLogQuotaData(ctx, startTimestamp, endTimestamp, modelName, username, tokenName, channel, group, userCategory, userID, tokenBreakdown)
	if err != nil {
		return stat, errors.New("查询统计数据失败")
	}
	stat.TotalTokens = tokens.TotalTokens
	stat.UncachedInputTokens = tokens.UncachedInputTokens
	stat.UncachedOutputTokens = tokens.UncachedOutputTokens
	stat.CacheReadTokens = tokens.CacheReadTokens
	stat.CacheWriteTokens = tokens.CacheWriteTokens

	return stat, nil
}

func SumUsedToken(logType int, startTimestamp int64, endTimestamp int64, modelName string, username string, tokenName string) (token int) {
	tx := LOG_DB.Table("logs").Select("COALESCE(sum(prompt_tokens), 0) + COALESCE(sum(completion_tokens), 0)")
	if username != "" {
		tx = tx.Where("username = ?", username)
	}
	if tokenName != "" {
		tx = tx.Where("token_name = ?", tokenName)
	}
	if startTimestamp != 0 {
		tx = tx.Where("created_at >= ?", startTimestamp)
	}
	if endTimestamp != 0 {
		tx = tx.Where("created_at <= ?", endTimestamp)
	}
	if modelName != "" {
		tx = tx.Where("model_name = ?", modelName)
	}
	tx.Where("type = ?", LogTypeConsume).Scan(&token)
	return token
}

func CountOldLog(ctx context.Context, targetTimestamp int64) (int64, error) {
	var total int64
	if err := LOG_DB.WithContext(ctx).Model(&Log{}).Where("created_at < ?", targetTimestamp).Count(&total).Error; err != nil {
		return 0, err
	}
	return total, nil
}

func DeleteOldLogBatch(ctx context.Context, targetTimestamp int64, limit int) (int64, error) {
	if limit <= 0 {
		limit = 100
	}
	if nil != ctx.Err() {
		return 0, ctx.Err()
	}

	if common.UsingLogDatabase(common.DatabaseTypeClickHouse) {
		// ClickHouse DELETE is a heavy mutation that rewrites data parts, so
		// per-batch mutations would be pathologically slow. Remove all matching
		// rows in a single synchronous mutation regardless of limit; the reported
		// count lets the caller's progress loop complete in one pass.
		total, err := CountOldLog(ctx, targetTimestamp)
		if err != nil {
			return 0, err
		}
		if total == 0 {
			return 0, nil
		}
		if err := LOG_DB.WithContext(ctx).Exec(
			"ALTER TABLE logs DELETE WHERE created_at < ? SETTINGS mutations_sync = 1",
			targetTimestamp,
		).Error; err != nil {
			return 0, err
		}
		return total, nil
	}

	result := LOG_DB.WithContext(ctx).Where("created_at < ?", targetTimestamp).Limit(limit).Delete(&Log{})
	if nil != result.Error {
		return 0, result.Error
	}
	return result.RowsAffected, nil
}

func DeleteOldLog(ctx context.Context, targetTimestamp int64, limit int) (int64, error) {
	if limit <= 0 {
		limit = 100
	}

	var total int64 = 0

	for {
		if nil != ctx.Err() {
			return total, ctx.Err()
		}

		rowsAffected, err := DeleteOldLogBatch(ctx, targetTimestamp, limit)
		if nil != err {
			return total, err
		}

		total += rowsAffected

		if rowsAffected < int64(limit) {
			break
		}
	}

	return total, nil
}

// quotaDataTotalTokensExpr 数据总览的总 Token 数：按 quota_data 四种类型 Token 相加
const quotaDataTotalTokensExpr = "COALESCE(SUM(uncached_input_tokens + uncached_output_tokens + cache_read_tokens + cache_write_tokens), 0)"

// UserStatRow holds per-user aggregated log data, used by batch department queries.
type UserStatRow struct {
	UserID              int   `gorm:"column:user_id"`
	TotalTokens         int64 `gorm:"column:total_tokens"`
	TotalQuota          int64 `gorm:"column:total_quota"`
	TotalReqs           int64 `gorm:"column:total_reqs"`
	UncachedInputTokens int64 `gorm:"column:uncached_input_tokens"`
	CacheReadTokens     int64 `gorm:"column:cache_read_tokens"`
	CacheWriteTokens    int64 `gorm:"column:cache_write_tokens"`
}

// GetUserStatsBatch returns per-user aggregated stats for all given user IDs in one query.
func GetUserStatsBatch(userIds []int, startTimestamp, endTimestamp int64) ([]UserStatRow, error) {
	if len(userIds) == 0 {
		return nil, nil
	}
	var rows []UserStatRow
	tx := DB.Table("quota_data").
		Select(`user_id,
			`+quotaDataTotalTokensExpr+` as total_tokens,
			COALESCE(SUM(uncached_input_tokens), 0) as uncached_input_tokens,
			COALESCE(SUM(cache_read_tokens), 0) as cache_read_tokens,
			COALESCE(SUM(cache_write_tokens), 0) as cache_write_tokens,
			COALESCE(SUM(quota), 0) as total_quota,
			COALESCE(SUM(count), 0) as total_reqs`).
		Where("user_id IN ?", userIds)

	if startTimestamp != 0 {
		tx = tx.Where("created_at >= ?", startTimestamp)
	}
	if endTimestamp != 0 {
		tx = tx.Where("created_at <= ?", endTimestamp)
	}

	if err := tx.Group("user_id").Scan(&rows).Error; err != nil {
		return nil, errors.New("查询用户统计数据失败")
	}
	return rows, nil
}

// ModelStatRow holds per-model aggregated stats.
type ModelStatRow struct {
	ModelName           string `json:"model_name" gorm:"column:model_name"`
	TotalTokens         int64  `json:"total_tokens" gorm:"column:total_tokens"`
	TotalQuota          int64  `json:"total_quota" gorm:"column:total_quota"`
	TotalReqs           int64  `json:"total_requests" gorm:"column:total_reqs"`
	UncachedInputTokens int64  `json:"uncached_input_tokens" gorm:"column:uncached_input_tokens"`
	CacheReadTokens     int64  `json:"cache_read_tokens" gorm:"column:cache_read_tokens"`
	CacheWriteTokens    int64  `json:"cache_write_tokens" gorm:"column:cache_write_tokens"`
}

// UserModelStatRow holds per-user per-model aggregated stats.
type UserModelStatRow struct {
	UserID      int    `gorm:"column:user_id"`
	ModelName   string `gorm:"column:model_name"`
	TotalQuota  int64  `gorm:"column:total_quota"`
	TotalTokens int64  `gorm:"column:total_tokens"`
	TotalReqs   int64  `gorm:"column:total_reqs"`
}

// GetUserModelStatsBatch returns per-user per-model stats for all given user IDs.
func GetUserModelStatsBatch(userIds []int, startTimestamp, endTimestamp int64) ([]UserModelStatRow, error) {
	if len(userIds) == 0 {
		return nil, nil
	}
	var rows []UserModelStatRow
	tx := DB.Table("quota_data").
		Select(`user_id,
			model_name,
			COALESCE(SUM(quota), 0) as total_quota,
			`+quotaDataTotalTokensExpr+` as total_tokens,
			COALESCE(SUM(count), 0) as total_reqs`).
		Where("user_id IN ?", userIds).
		Where("model_name != ''")

	if startTimestamp != 0 {
		tx = tx.Where("created_at >= ?", startTimestamp)
	}
	if endTimestamp != 0 {
		tx = tx.Where("created_at <= ?", endTimestamp)
	}

	if err := tx.Group("user_id, model_name").Order("total_quota DESC").Scan(&rows).Error; err != nil {
		return nil, errors.New("查询用户模型统计数据失败")
	}
	return rows, nil
}

// GetModelStats returns per-model aggregated stats for the given user IDs, ordered by quota desc.
// A non-positive limit returns all models.
func GetModelStats(userIds []int, startTimestamp, endTimestamp int64, limit int) ([]ModelStatRow, error) {
	if len(userIds) == 0 {
		return nil, nil
	}
	var rows []ModelStatRow
	tx := DB.Table("quota_data").
		Select(`model_name,
			`+quotaDataTotalTokensExpr+` as total_tokens,
			COALESCE(SUM(uncached_input_tokens), 0) as uncached_input_tokens,
			COALESCE(SUM(cache_read_tokens), 0) as cache_read_tokens,
			COALESCE(SUM(cache_write_tokens), 0) as cache_write_tokens,
			COALESCE(SUM(quota), 0) as total_quota,
			COALESCE(SUM(count), 0) as total_reqs`).
		Where("user_id IN ?", userIds).
		Where("model_name != ''")

	if startTimestamp != 0 {
		tx = tx.Where("created_at >= ?", startTimestamp)
	}
	if endTimestamp != 0 {
		tx = tx.Where("created_at <= ?", endTimestamp)
	}

	tx = tx.Group("model_name").Order("total_quota DESC")
	if limit > 0 {
		tx = tx.Limit(limit)
	}
	if err := tx.Scan(&rows).Error; err != nil {
		return nil, errors.New("查询模型统计数据失败")
	}
	return rows, nil
}

// DailyStatRow holds per-day aggregated stats.
type DailyStatRow struct {
	UncachedInputTokens int64  `json:"uncached_input_tokens" gorm:"column:uncached_input_tokens"`
	CacheReadTokens     int64  `json:"cache_read_tokens" gorm:"column:cache_read_tokens"`
	CacheWriteTokens    int64  `json:"cache_write_tokens" gorm:"column:cache_write_tokens"`
	Date                string `json:"date" gorm:"column:date"`
	TotalTokens         int64  `json:"total_tokens" gorm:"column:total_tokens"`
	TotalQuota          int64  `json:"total_quota" gorm:"column:total_quota"`
	TotalReqs           int64  `json:"total_requests" gorm:"column:total_reqs"`
}

// GetDailyStats returns per-day aggregated stats for the given user IDs.
func GetDailyStats(userIds []int, startTimestamp, endTimestamp int64) ([]DailyStatRow, error) {
	if len(userIds) == 0 {
		return nil, nil
	}

	dateExpr := "DATE(FROM_UNIXTIME(created_at))"
	if common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		dateExpr = "DATE(created_at, 'unixepoch')"
	} else if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		dateExpr = "TO_CHAR(TO_TIMESTAMP(created_at), 'YYYY-MM-DD')"
	}

	var rows []DailyStatRow
	tx := DB.Table("quota_data").
		Select(dateExpr+` as date,
			`+quotaDataTotalTokensExpr+` as total_tokens,
			COALESCE(SUM(uncached_input_tokens), 0) as uncached_input_tokens,
			COALESCE(SUM(cache_read_tokens), 0) as cache_read_tokens,
			COALESCE(SUM(cache_write_tokens), 0) as cache_write_tokens,
			COALESCE(SUM(quota), 0) as total_quota,
			COALESCE(SUM(count), 0) as total_reqs`).
		Where("user_id IN ?", userIds)

	if startTimestamp != 0 {
		tx = tx.Where("created_at >= ?", startTimestamp)
	}
	if endTimestamp != 0 {
		tx = tx.Where("created_at <= ?", endTimestamp)
	}

	if err := tx.Group("date").Order("date ASC").Scan(&rows).Error; err != nil {
		return nil, errors.New("查询每日统计数据失败")
	}
	return rows, nil
}

// ModelDailyStatRow holds per-model per-day aggregated usage and cost.
type ModelDailyStatRow struct {
	Date        string `json:"date" gorm:"column:date"`
	ModelName   string `json:"model_name" gorm:"column:model_name"`
	TotalTokens int64  `json:"total_tokens" gorm:"column:total_tokens"`
	TotalQuota  int64  `json:"total_quota" gorm:"column:total_quota"`
}

// GetModelDailyStats returns per-model per-day token stats for the given user IDs, limited to the top N models.
func GetModelDailyStats(userIds []int, startTimestamp, endTimestamp int64, topN int) ([]ModelDailyStatRow, error) {
	if len(userIds) == 0 {
		return nil, nil
	}

	topModels, err := GetModelStats(userIds, startTimestamp, endTimestamp, topN)
	if err != nil {
		return nil, err
	}
	if len(topModels) == 0 {
		return nil, nil
	}
	modelNames := make([]string, len(topModels))
	for i, m := range topModels {
		modelNames[i] = m.ModelName
	}
	return GetModelDailyStatsForModels(userIds, startTimestamp, endTimestamp, modelNames)
}

// GetModelDailyStatsForModels returns per-model per-day token stats for the specified model names.
func GetModelDailyStatsForModels(userIds []int, startTimestamp, endTimestamp int64, modelNames []string) ([]ModelDailyStatRow, error) {
	if len(userIds) == 0 || len(modelNames) == 0 {
		return nil, nil
	}

	dateExpr := "DATE(FROM_UNIXTIME(created_at))"
	if common.UsingMainDatabase(common.DatabaseTypeSQLite) {
		dateExpr = "DATE(created_at, 'unixepoch')"
	} else if common.UsingMainDatabase(common.DatabaseTypePostgreSQL) {
		dateExpr = "TO_CHAR(TO_TIMESTAMP(created_at), 'YYYY-MM-DD')"
	}

	var rows []ModelDailyStatRow
	tx := DB.Table("quota_data").
		Select(dateExpr+` as date, model_name,
			`+quotaDataTotalTokensExpr+` as total_tokens,
			COALESCE(SUM(quota), 0) as total_quota`).
		Where("user_id IN ?", userIds).
		Where("model_name IN ?", modelNames)

	if startTimestamp != 0 {
		tx = tx.Where("created_at >= ?", startTimestamp)
	}
	if endTimestamp != 0 {
		tx = tx.Where("created_at <= ?", endTimestamp)
	}

	if err := tx.Group("date, model_name").Order("date ASC").Scan(&rows).Error; err != nil {
		return nil, errors.New("查询模型每日统计数据失败")
	}
	return rows, nil
}

// DepartmentStat holds aggregated statistics for a department.
type DepartmentStat struct {
	TotalTokens                int64      `json:"total_tokens"`
	UncachedInputTokens        int64      `json:"uncached_input_tokens"`
	UncachedOutputTokens       int64      `json:"uncached_output_tokens"`
	CacheReadTokens            int64      `json:"cache_read_tokens"`
	CacheWriteTokens           int64      `json:"cache_write_tokens"`
	TotalQuota                 int64      `json:"total_quota"`
	TotalAmountCNY             float64    `json:"total_amount_cny"`
	TotalRequests              int64      `json:"total_requests"`
	UnitPricePer100MTokens     float64    `json:"unit_price_per_100m_tokens"`
	RegisteredUsers            int64      `json:"registered_users"`
	UnregisteredUsers          int64      `json:"unregistered_users"`
	ActiveUsers                int64      `json:"active_users"`
	ActiveUserRate             float64    `json:"active_user_rate"`
	AvgTokensPerActiveUserMT   float64    `json:"avg_tokens_per_active_user_mt"`
	ActiveUserRequestThreshold int64      `json:"active_user_request_threshold"`
	ActiveUserTokenThreshold   int64      `json:"active_user_token_threshold"`
	ActiveUserFormula          [3]float64 `json:"active_user_formula"`
	// CostBuckets groups the audience by how much each user spent during the
	// period, ordered from the lowest spend range to the highest.
	CostBuckets []CostBucket `json:"cost_buckets"`
	// HighCostUsers counts users whose spend exceeded HighCostThresholdCNY.
	HighCostUsers        int64   `json:"high_cost_users"`
	HighCostUserRate     float64 `json:"high_cost_user_rate"`
	HighCostThresholdCNY float64 `json:"high_cost_threshold_cny"`
}

// CostBucket describes how many users fall inside a spend range for a period.
// MaxAmountCNY is exclusive and zero means the range has no upper bound.
type CostBucket struct {
	MinAmountCNY float64 `json:"min_amount_cny"`
	MaxAmountCNY float64 `json:"max_amount_cny"`
	Users        int64   `json:"users"`
}

// GetDepartmentStats aggregates statistics for a set of user IDs within a time range.
// Metrics come from quota_data without querying individual logs.
func GetDepartmentStats(userIds []int, startTimestamp, endTimestamp int64, activeUserRequestThreshold, activeUserTokenThreshold int64, activeUserFormula [3]float64) (*DepartmentStat, error) {
	if len(userIds) == 0 {
		return &DepartmentStat{
			ActiveUserRequestThreshold: activeUserRequestThreshold,
			ActiveUserTokenThreshold:   activeUserTokenThreshold,
			ActiveUserFormula:          activeUserFormula,
		}, nil
	}

	type quotaResult struct {
		TotalTokens          int64 `gorm:"column:total_tokens"`
		UncachedInputTokens  int64 `gorm:"column:uncached_input_tokens"`
		UncachedOutputTokens int64 `gorm:"column:uncached_output_tokens"`
		CacheReadTokens      int64 `gorm:"column:cache_read_tokens"`
		CacheWriteTokens     int64 `gorm:"column:cache_write_tokens"`
		TotalQuota           int64 `gorm:"column:total_quota"`
		TotalReqs            int64 `gorm:"column:total_reqs"`
	}

	var qr quotaResult
	tx := DB.Table("quota_data").
		Select(quotaDataTotalTokensExpr+` as total_tokens,
			COALESCE(SUM(uncached_input_tokens), 0) as uncached_input_tokens,
			COALESCE(SUM(uncached_output_tokens), 0) as uncached_output_tokens,
			COALESCE(SUM(cache_read_tokens), 0) as cache_read_tokens,
			COALESCE(SUM(cache_write_tokens), 0) as cache_write_tokens,
			COALESCE(SUM(quota), 0) as total_quota,
			COALESCE(SUM(count), 0) as total_reqs`).
		Where("user_id IN ?", userIds)

	if startTimestamp != 0 {
		tx = tx.Where("created_at >= ?", startTimestamp)
	}
	if endTimestamp != 0 {
		tx = tx.Where("created_at <= ?", endTimestamp)
	}
	if err := tx.Scan(&qr).Error; err != nil {
		return nil, errors.New("查询部门统计数据失败")
	}

	var activeUsers int64
	activeUserTx := DB.Table("quota_data").
		Select("user_id").
		Where("user_id IN ?", userIds)
	if startTimestamp != 0 {
		activeUserTx = activeUserTx.Where("created_at >= ?", startTimestamp)
	}
	if endTimestamp != 0 {
		activeUserTx = activeUserTx.Where("created_at <= ?", endTimestamp)
	}
	activeUserTx = activeUserTx.Group("user_id").
		Having("SUM(count) >= ? OR SUM(token_used) >= ?", activeUserRequestThreshold, activeUserTokenThreshold)
	if err := DB.Table("(?) AS active_users", activeUserTx).
		Count(&activeUsers).Error; err != nil {
		return nil, errors.New("查询部门使用人数失败")
	}

	stat := &DepartmentStat{
		TotalTokens:                qr.TotalTokens,
		UncachedInputTokens:        qr.UncachedInputTokens,
		UncachedOutputTokens:       qr.UncachedOutputTokens,
		CacheReadTokens:            qr.CacheReadTokens,
		CacheWriteTokens:           qr.CacheWriteTokens,
		TotalQuota:                 qr.TotalQuota,
		TotalRequests:              qr.TotalReqs,
		ActiveUsers:                activeUsers,
		ActiveUserRequestThreshold: activeUserRequestThreshold,
		ActiveUserTokenThreshold:   activeUserTokenThreshold,
		ActiveUserFormula:          activeUserFormula,
	}

	return stat, nil
}
