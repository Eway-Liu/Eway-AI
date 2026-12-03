package model

import (
	"github.com/QuantumNous/new-api/common"
)

// usageStatisticsRows filters retained settlement logs before hourly aggregation.
// Archived quota_data is intentionally not mixed into exact log statistics.
func usageStatisticsRows(start, end int64, username string, userID int) ([]*QuotaData, error) {
	rows := make([]*QuotaData, 0)
	query := LOG_DB.Model(&Log{}).
		Select("user_id, username, model_name, created_at, quota, prompt_tokens, completion_tokens, token_id, channel_id, "+logGroupCol+", other").
		Where("type = ?", LogTypeConsume)
	if start > 0 {
		query = query.Where("created_at >= ?", start)
	}
	if end > 0 {
		query = query.Where("created_at < ?", end)
	}
	if username != "" {
		query = query.Where("username = ?", username)
	}
	if userID > 0 {
		query = query.Where("user_id = ?", userID)
	}
	// Stream the result instead of materializing every log in the requested range.
	cursor, err := query.Rows()
	if err != nil {
		return nil, err
	}
	defer cursor.Close()
	type key struct {
		userID, tokenID, channelID   int
		username, model, group, node string
		hour                         int64
	}
	aggregated := make(map[key]*QuotaData)
	for cursor.Next() {
		var log Log
		if err := LOG_DB.ScanRows(cursor, &log); err != nil {
			return nil, err
		}
		var metadata struct {
			CacheTokens      int64 `json:"cache_tokens"`
			CacheWriteTokens int64 `json:"cache_write_tokens"`
			Admin            struct {
				Node string `json:"node_name"`
			} `json:"admin_info"`
		}
		// Missing historical node metadata is unknown; do not attribute it to today's node.
		_ = common.UnmarshalJsonStr(log.Other, &metadata)
		k := key{log.UserId, log.TokenId, log.ChannelId, log.Username, log.ModelName, log.Group, metadata.Admin.Node, log.CreatedAt - log.CreatedAt%3600}
		row := aggregated[k]
		if row == nil {
			row = &QuotaData{UserID: log.UserId, Username: log.Username, ModelName: log.ModelName, CreatedAt: k.hour, UseGroup: log.Group, TokenID: log.TokenId, ChannelID: log.ChannelId, NodeName: metadata.Admin.Node}
			aggregated[k] = row
			rows = append(rows, row)
		}
		row.Count++
		row.Quota += log.Quota
		row.TokenUsed += log.PromptTokens + log.CompletionTokens
		row.PromptTokens += log.PromptTokens
		row.CompletionTokens += log.CompletionTokens
		row.CacheReadTokens += max(0, metadata.CacheTokens)
		row.CacheCreationTokens += max(0, metadata.CacheWriteTokens)
	}
	return rows, cursor.Err()
}
