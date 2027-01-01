package model

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// QuotaData 柱状图数据
type QuotaData struct {
	Id          int    `json:"id"`
	UserID      int    `json:"user_id" gorm:"index"`
	Username    string `json:"username" gorm:"index:idx_qdt_model_user_name,priority:2;size:64;default:''"`
	DisplayName string `json:"display_name" gorm:"->"`
	AvatarUrl   string `json:"avatar_url" gorm:"->"`
	ModelName   string `json:"model_name" gorm:"index:idx_qdt_model_user_name,priority:1;size:64;default:''"`
	CreatedAt   int64  `json:"created_at" gorm:"type:time;precision:3;serializer:unixseconds;index:idx_qdt_created_at,priority:2;autoCreateTime"`
	UseGroup    string `json:"use_group" gorm:"index;size:64;default:''"`
	TokenID     int    `json:"token_id" gorm:"index;default:0"`
	ChannelID   int    `json:"channel_id" gorm:"index;default:0"`
	NodeName    string `json:"node_name" gorm:"index;size:64;default:''"`
	TokenUsed   int    `json:"token_used" gorm:"default:0"`
	Count       int    `json:"count" gorm:"default:0"`
	Quota       int    `json:"quota" gorm:"default:0"`
	// 非缓存输入 / 非缓存输出 / 缓存读取 / 缓存写入 token 数
	UncachedInputTokens  int   `json:"uncached_input_tokens" gorm:"default:0"`
	UncachedOutputTokens int   `json:"uncached_output_tokens" gorm:"default:0"`
	CacheReadTokens      int64 `json:"cache_read_tokens" gorm:"default:0"`
	CacheWriteTokens     int64 `json:"cache_write_tokens" gorm:"default:0"`
	InputTokens          int64 `json:"input_tokens" gorm:"default:0"`
	CacheRateReadTokens  int64 `json:"cache_rate_read_tokens" gorm:"default:0"`
}

type QuotaDataLogParams struct {
	UserID               int
	Username             string
	ModelName            string
	Quota                int
	CreatedAt            int64
	TokenUsed            int
	UseGroup             string
	TokenID              int
	ChannelID            int
	NodeName             string
	UncachedInputTokens  int
	UncachedOutputTokens int
	CacheReadTokens      int64
	CacheWriteTokens     int64
	InputTokens          int64
}

// StartQuotaDataUpdater uses one writer for periodic and final saves. Its
// shutdown budget includes a write that was already running at SIGTERM.
func StartQuotaDataUpdater() func(context.Context) error {
	ctx, cancel := context.WithCancel(context.Background())
	stop := make(chan struct{})
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			saveQuotaDataCache(ctx)
			select {
			case <-stop:
				saveQuotaDataCache(ctx)
				return
			case <-time.After(time.Duration(max(1, common.DataExportInterval)) * time.Minute):
			}
		}
	}()
	return func(deadline context.Context) error {
		defer cancel()
		close(stop)
		return common.WaitForShutdown(deadline, done)
	}
}

var CacheQuotaData = make(map[string]*QuotaData)
var CacheQuotaDataLock = sync.Mutex{}

func logQuotaDataCache(quotaData *QuotaData) {
	key := fmt.Sprintf("%d\x00%s\x00%s\x00%d\x00%s\x00%d\x00%d\x00%s",
		quotaData.UserID,
		quotaData.Username,
		quotaData.ModelName,
		quotaData.CreatedAt,
		quotaData.UseGroup,
		quotaData.TokenID,
		quotaData.ChannelID,
		quotaData.NodeName,
	)
	cachedQuotaData, ok := CacheQuotaData[key]
	if ok {
		cachedQuotaData.Count += quotaData.Count
		cachedQuotaData.Quota += quotaData.Quota
		cachedQuotaData.TokenUsed += quotaData.TokenUsed
		cachedQuotaData.UncachedInputTokens += quotaData.UncachedInputTokens
		cachedQuotaData.UncachedOutputTokens += quotaData.UncachedOutputTokens
		cachedQuotaData.CacheReadTokens += quotaData.CacheReadTokens
		cachedQuotaData.CacheWriteTokens += quotaData.CacheWriteTokens
		cachedQuotaData.InputTokens += quotaData.InputTokens
		cachedQuotaData.CacheRateReadTokens += quotaData.CacheRateReadTokens
		quotaData = cachedQuotaData
	}
	CacheQuotaData[key] = quotaData
}

func LogQuotaData(params QuotaDataLogParams) {
	// 只精确到小时
	createdAt := params.CreatedAt - (params.CreatedAt % 3600)
	quotaData := &QuotaData{
		UserID:               params.UserID,
		Username:             params.Username,
		ModelName:            params.ModelName,
		CreatedAt:            createdAt,
		UseGroup:             params.UseGroup,
		TokenID:              params.TokenID,
		ChannelID:            params.ChannelID,
		NodeName:             params.NodeName,
		Count:                1,
		Quota:                params.Quota,
		TokenUsed:            params.TokenUsed,
		UncachedInputTokens:  params.UncachedInputTokens,
		UncachedOutputTokens: params.UncachedOutputTokens,
		CacheReadTokens:      params.CacheReadTokens,
		CacheWriteTokens:     params.CacheWriteTokens,
	}
	if params.InputTokens > 0 && params.CacheReadTokens >= 0 && params.CacheReadTokens <= params.InputTokens {
		quotaData.InputTokens = params.InputTokens
		quotaData.CacheRateReadTokens = params.CacheReadTokens
	}

	CacheQuotaDataLock.Lock()
	defer CacheQuotaDataLock.Unlock()
	logQuotaDataCache(quotaData)
}

func saveQuotaDataCache(ctx context.Context) {
	if ctx.Err() != nil || !common.DataExportEnabled {
		return
	}
	// A blocked save must not hold up request completion during HTTP drain.
	CacheQuotaDataLock.Lock()
	pending := CacheQuotaData
	CacheQuotaData = make(map[string]*QuotaData)
	CacheQuotaDataLock.Unlock()

	saved := 0
	for _, quotaData := range pending {
		if ctx.Err() != nil {
			return
		}
		db := DB.WithContext(ctx)
		// Each entry increments count, so an unchanged row cannot be a match.
		result := db.Table("quota_data").
			Where("user_id = ? and username = ? and model_name = ? and created_at = ? and use_group = ? and token_id = ? and channel_id = ? and node_name = ?",
				quotaData.UserID, quotaData.Username, quotaData.ModelName, unixTime(quotaData.CreatedAt), quotaData.UseGroup, quotaData.TokenID, quotaData.ChannelID, quotaData.NodeName).
			Updates(map[string]any{
				"count":                  gorm.Expr("count + ?", quotaData.Count),
				"quota":                  gorm.Expr("quota + ?", quotaData.Quota),
				"token_used":             gorm.Expr("token_used + ?", quotaData.TokenUsed),
				"cache_read_tokens":      gorm.Expr("cache_read_tokens + ?", quotaData.CacheReadTokens),
				"uncached_input_tokens":  gorm.Expr("uncached_input_tokens + ?", quotaData.UncachedInputTokens),
				"uncached_output_tokens": gorm.Expr("uncached_output_tokens + ?", quotaData.UncachedOutputTokens),
				"cache_write_tokens":     gorm.Expr("cache_write_tokens + ?", quotaData.CacheWriteTokens),
				"input_tokens":           gorm.Expr("input_tokens + ?", quotaData.InputTokens),
				"cache_rate_read_tokens": gorm.Expr("cache_rate_read_tokens + ?", quotaData.CacheRateReadTokens),
			})
		if result.Error == nil && result.RowsAffected == 0 {
			result = db.Table("quota_data").Create(quotaData)
		}
		if result.Error != nil {
			common.SysError(common.LogText("failed to save dashboard data: %v", result.Error))
			continue
		}
		saved++
	}
	if saved > 0 {
		common.SysLog(common.LogText("saved dashboard data, %d records", saved))
	}
}

const quotaDataTotals = "sum(count) as count, sum(quota) as quota, sum(token_used) as token_used, " +
	"sum(uncached_input_tokens) as uncached_input_tokens, sum(uncached_output_tokens) as uncached_output_tokens, " +
	"sum(cache_read_tokens) as cache_read_tokens, sum(cache_write_tokens) as cache_write_tokens, " +
	"sum(input_tokens) as input_tokens, sum(cache_rate_read_tokens) as cache_rate_read_tokens"

func applyQuotaDataUsernameFilter(query *gorm.DB, keyword string) (*gorm.DB, error) {
	trimmedKeyword := strings.TrimSpace(keyword)
	if trimmedKeyword == "" {
		return query, nil
	}

	matchedUsers := make([]User, 0)
	likeKeyword := "%" + trimmedKeyword + "%"
	err := DB.Model(&User{}).
		Select("username").
		Where("username = ? OR display_name = ? OR username LIKE ? OR display_name LIKE ?", trimmedKeyword, trimmedKeyword, likeKeyword, likeKeyword).
		Find(&matchedUsers).Error
	if err != nil {
		return query, err
	}

	usernameSet := map[string]struct{}{
		trimmedKeyword: {},
	}
	usernames := []string{trimmedKeyword}
	for _, user := range matchedUsers {
		if user.Username == "" {
			continue
		}
		if _, exists := usernameSet[user.Username]; exists {
			continue
		}
		usernameSet[user.Username] = struct{}{}
		usernames = append(usernames, user.Username)
	}

	return query.Where("username IN ? OR username LIKE ?", usernames, likeKeyword), nil
}

func GetQuotaDataByUsername(username string, startTime int64, endTime int64) (quotaData []*QuotaData, err error) {
	// 从quota_data表中查询数据
	query := DB.Table("quota_data").
		Select("user_id, username, model_name, created_at, "+quotaDataTotals).
		Where("created_at >= ? and created_at <= ?", unixTime(startTime), unixTime(endTime))
	query, err = applyQuotaDataUsernameFilter(query, username)
	if err != nil {
		return nil, err
	}
	err = query.
		Group("user_id, username, model_name, created_at").
		Find(&quotaData).Error
	return quotaData, err
}

func GetQuotaDataByUserId(userId int, startTime int64, endTime int64) (quotaData []*QuotaData, err error) {
	err = DB.Table("quota_data").
		Select("user_id, username, model_name, created_at, "+quotaDataTotals).
		Where("user_id = ? and created_at >= ? and created_at <= ?", userId, unixTime(startTime), unixTime(endTime)).
		Group("user_id, username, model_name, created_at").
		Find(&quotaData).Error
	return quotaData, err
}

func GetQuotaDataGroupByUser(startTime int64, endTime int64) (quotaData []*QuotaData, err error) {
	err = DB.Table("quota_data").
		Select("quota_data.user_id, quota_data.username, users.display_name, users.avatar_url, quota_data.created_at, sum(quota_data.count) as count, sum(quota_data.quota) as quota, sum(quota_data.token_used) as token_used, sum(quota_data.uncached_input_tokens) as uncached_input_tokens, sum(quota_data.uncached_output_tokens) as uncached_output_tokens, sum(quota_data.cache_read_tokens) as cache_read_tokens, sum(quota_data.cache_write_tokens) as cache_write_tokens, sum(quota_data.input_tokens) as input_tokens, sum(quota_data.cache_rate_read_tokens) as cache_rate_read_tokens").
		Joins("LEFT JOIN users ON users.id = quota_data.user_id").
		Where("quota_data.created_at >= ? and quota_data.created_at <= ?", unixTime(startTime), unixTime(endTime)).
		Group("quota_data.user_id, quota_data.username, users.display_name, users.avatar_url, quota_data.created_at").
		Find(&quotaData).Error
	return quotaData, err
}

func GetAllQuotaDates(startTime int64, endTime int64, username string) (quotaData []*QuotaData, err error) {
	if username != "" {
		return GetQuotaDataByUsername(username, startTime, endTime)
	}

	err = DB.Table("quota_data").
		Select("model_name, created_at, "+quotaDataTotals).
		Where("created_at >= ? and created_at <= ?", unixTime(startTime), unixTime(endTime)).
		Group("model_name, created_at").
		Find(&quotaData).Error
	return quotaData, err
}
