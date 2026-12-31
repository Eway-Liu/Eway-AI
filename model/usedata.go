package model

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm"
)

// QuotaData 柱状图数据
type QuotaData struct {
	Id        int    `json:"id"`
	UserID    int    `json:"user_id" gorm:"index;index:idx_wallet_quota_user_time,priority:1"`
	Username  string `json:"username" gorm:"index:idx_qdt_model_user_name,priority:2;size:64;default:''"`
	ModelName string `json:"model_name" gorm:"index:idx_qdt_model_user_name,priority:1;size:64;default:''"`
	CreatedAt int64  `json:"created_at" gorm:"bigint;index:idx_qdt_created_at,priority:2;index:idx_wallet_quota_user_time,priority:2"`
	UseGroup  string `json:"use_group" gorm:"index;size:64;default:''"`
	TokenID   int    `json:"token_id" gorm:"index;default:0"`
	ChannelID int    `json:"channel_id" gorm:"index;default:0"`
	NodeName  string `json:"node_name" gorm:"index;size:64;default:''"`
	TokenUsed int    `json:"token_used" gorm:"default:0"`
	// Input and output totals are computed from consume logs for the dashboard and are not stored.
	PromptTokens        int   `json:"prompt_tokens" gorm:"-:all"`
	CompletionTokens    int   `json:"completion_tokens" gorm:"-:all"`
	Count               int   `json:"count" gorm:"default:0"`
	Quota               int   `json:"quota" gorm:"default:0"`
	CacheReadTokens     int64 `json:"cache_read_tokens" gorm:"default:0"`
	CacheCreationTokens int64 `json:"cache_creation_tokens" gorm:"default:0"`
}

type QuotaDataLogParams struct {
	UserID              int
	Username            string
	ModelName           string
	Quota               int
	CreatedAt           int64
	TokenUsed           int
	CacheReadTokens     int64
	CacheCreationTokens int64
	UseGroup            string
	TokenID             int
	ChannelID           int
	NodeName            string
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
	count := quotaData.Count
	quota := quotaData.Quota
	tokenUsed := quotaData.TokenUsed
	cachedQuotaData, ok := CacheQuotaData[key]
	if ok {
		cachedQuotaData.Count += count
		cachedQuotaData.Quota += quota
		cachedQuotaData.TokenUsed += tokenUsed
		cachedQuotaData.CacheReadTokens += quotaData.CacheReadTokens
		cachedQuotaData.CacheCreationTokens += quotaData.CacheCreationTokens
		quotaData = cachedQuotaData
	}
	CacheQuotaData[key] = quotaData
}

func LogQuotaData(params QuotaDataLogParams) {
	// 只精确到小时
	createdAt := params.CreatedAt - (params.CreatedAt % 3600)
	quotaData := &QuotaData{
		UserID:              params.UserID,
		Username:            params.Username,
		ModelName:           params.ModelName,
		CreatedAt:           createdAt,
		UseGroup:            params.UseGroup,
		TokenID:             params.TokenID,
		ChannelID:           params.ChannelID,
		NodeName:            params.NodeName,
		Count:               1,
		Quota:               params.Quota,
		TokenUsed:           params.TokenUsed,
		CacheReadTokens:     max(0, params.CacheReadTokens),
		CacheCreationTokens: max(0, params.CacheCreationTokens),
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
				quotaData.UserID, quotaData.Username, quotaData.ModelName, quotaData.CreatedAt, quotaData.UseGroup, quotaData.TokenID, quotaData.ChannelID, quotaData.NodeName).
			Updates(map[string]any{
				"count":                 gorm.Expr("count + ?", quotaData.Count),
				"quota":                 gorm.Expr("quota + ?", quotaData.Quota),
				"token_used":            gorm.Expr("token_used + ?", quotaData.TokenUsed),
				"cache_read_tokens":     gorm.Expr("cache_read_tokens + ?", quotaData.CacheReadTokens),
				"cache_creation_tokens": gorm.Expr("cache_creation_tokens + ?", quotaData.CacheCreationTokens),
			})
		if result.Error == nil && result.RowsAffected == 0 {
			result = db.Table("quota_data").Create(quotaData)
		}
		if result.Error != nil {
			common.SysError(common.LogText("failed to save dashboard data: %v", result.Error))
			// Keep the row for the next save.
			CacheQuotaDataLock.Lock()
			logQuotaDataCache(quotaData)
			CacheQuotaDataLock.Unlock()
			continue
		}
		saved++
	}
	if saved > 0 {
		common.SysLog(common.LogText("saved dashboard data, %d records", saved))
	}
}

func GetQuotaDataByUsername(username string, startTime int64, endTime int64) ([]*QuotaData, error) {
	return quotaStatisticsByTime(startTime, endTime, username, 0, false)
}

func GetQuotaDataByUserId(userId int, startTime int64, endTime int64) ([]*QuotaData, error) {
	if userId <= 0 {
		return nil, errors.New("invalid user id")
	}
	return quotaStatisticsByTime(startTime, endTime, "", userId, false)
}

func GetQuotaDataGroupByUser(startTime int64, endTime int64) ([]*QuotaData, error) {
	return quotaStatisticsByTime(startTime, endTime, "", 0, true)
}

func GetAllQuotaDates(startTime int64, endTime int64, username string) ([]*QuotaData, error) {
	return quotaStatisticsByTime(startTime, endTime, username, 0, false)
}

func quotaStatisticsByTime(start, end int64, username string, userID int, groupByUser bool) ([]*QuotaData, error) {
	facts, err := usageStatisticsRows(start, end, username, userID)
	if err != nil {
		return nil, err
	}
	type key struct {
		username, model string
		hour            int64
	}
	byTime := make(map[key]*QuotaData)
	rows := make([]*QuotaData, 0)
	for _, fact := range facts {
		k := key{model: fact.ModelName, hour: fact.CreatedAt}
		if groupByUser {
			k.username, k.model = fact.Username, ""
		}
		row := byTime[k]
		if row == nil {
			// Return only the public chart projection, not node/channel metadata.
			row = &QuotaData{Username: k.username, ModelName: k.model, CreatedAt: k.hour}
			if userID > 0 || username != "" {
				row.UserID, row.Username = fact.UserID, fact.Username
			}
			byTime[k] = row
			rows = append(rows, row)
		}
		row.Count += fact.Count
		row.Quota += fact.Quota
		row.TokenUsed += fact.TokenUsed
		row.PromptTokens += fact.PromptTokens
		row.CompletionTokens += fact.CompletionTokens
		row.CacheReadTokens += fact.CacheReadTokens
		row.CacheCreationTokens += fact.CacheCreationTokens
	}
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].CreatedAt != rows[j].CreatedAt {
			return rows[i].CreatedAt < rows[j].CreatedAt
		}
		if rows[i].Username != rows[j].Username {
			return rows[i].Username < rows[j].Username
		}
		return rows[i].ModelName < rows[j].ModelName
	})
	return rows, nil
}
