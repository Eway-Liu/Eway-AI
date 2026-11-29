package model

import "sort"

type RankingQuotaTotal struct {
	ModelName   string `json:"model_name"`
	TotalTokens int64  `json:"total_tokens"`
}

type RankingQuotaBucket struct {
	ModelName string `json:"model_name"`
	Bucket    int64  `json:"bucket"`
	Tokens    int64  `json:"tokens"`
}

func GetRankingQuotaTotals(startTime, endTime int64) ([]RankingQuotaTotal, error) {
	facts, err := usageStatisticsRows(startTime, endTime, "", 0)
	if err != nil {
		return nil, err
	}
	totals := make(map[string]int64)
	for _, fact := range facts {
		totals[fact.ModelName] += int64(fact.TokenUsed)
	}
	rows := make([]RankingQuotaTotal, 0, len(totals))
	for name, tokens := range totals {
		if name != "" && tokens > 0 {
			rows = append(rows, RankingQuotaTotal{name, tokens})
		}
	}
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].TotalTokens == rows[j].TotalTokens {
			return rows[i].ModelName < rows[j].ModelName
		}
		return rows[i].TotalTokens > rows[j].TotalTokens
	})
	return rows, nil
}

type ModelUsageTotal struct {
	ModelName string `json:"model_name"`
	Requests  int64  `json:"requests"`
	Tokens    int64  `json:"tokens"`
}

// GetModelUsageTotals sums requests and tokens per model, including models
// that used no tokens.
func GetModelUsageTotals(startTime int64, endTime int64) ([]ModelUsageTotal, error) {
	var rows []ModelUsageTotal
	query := DB.Table("quota_data").
		Select("model_name, sum(count) as requests, sum(token_used) as tokens").
		Where("model_name <> ''").
		Group("model_name")
	if startTime > 0 {
		query = query.Where("created_at >= ?", startTime)
	}
	if endTime > 0 {
		query = query.Where("created_at <= ?", endTime)
	}
	err := query.Find(&rows).Error
	return rows, err
}

func GetRankingQuotaBuckets(startTime, endTime, bucketSize int64) ([]RankingQuotaBucket, error) {
	if bucketSize < 3600 {
		bucketSize = 3600
	}
	facts, err := usageStatisticsRows(startTime, endTime, "", 0)
	if err != nil {
		return nil, err
	}
	type key struct {
		model  string
		bucket int64
	}
	totals := make(map[key]int64)
	for _, fact := range facts {
		totals[key{fact.ModelName, fact.CreatedAt / bucketSize * bucketSize}] += int64(fact.TokenUsed)
	}
	rows := make([]RankingQuotaBucket, 0, len(totals))
	for k, tokens := range totals {
		if k.model != "" && tokens > 0 {
			rows = append(rows, RankingQuotaBucket{k.model, k.bucket, tokens})
		}
	}
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].Bucket == rows[j].Bucket {
			return rows[i].ModelName < rows[j].ModelName
		}
		return rows[i].Bucket < rows[j].Bucket
	})
	return rows, nil
}
