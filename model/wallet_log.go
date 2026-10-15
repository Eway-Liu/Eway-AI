package model

import (
	"encoding/json"
	"github.com/QuantumNous/new-api/common"
	"sort"
	"strings"
)

// WalletLog deliberately excludes redemption keys and other users' information.
type WalletLog struct {
	Id             int     `json:"id"`
	Kind           string  `json:"kind"`
	CreatedAt      int64   `json:"created_at"`
	Quota          int64   `json:"quota"`
	Money          float64 `json:"money"`
	Count          int64   `json:"count"`
	TradeNo        string  `json:"trade_no"`
	PaymentMethod  string  `json:"payment_method"`
	Status         string  `json:"status"`
	BalanceAfter   *int64  `json:"balance_after"`
	SnapshotAt     int64   `json:"snapshot_at"`
	AdjustmentMode string  `json:"adjustment_mode"`
}

func GetWalletLogs(userId int, start, end int64, kind string, page, pageSize int) ([]WalletLog, bool, error) {
	offset := (page - 1) * pageSize
	limit := pageSize + 1
	if kind == "all" {
		limit += offset
	}
	queries := []string{}
	args := []any{}
	if kind == "all" || kind == "topup" {
		integerType := "BIGINT"
		if DB.Dialector.Name() == "mysql" {
			integerType = "SIGNED"
		}
		queries = append(queries, `SELECT id, 'topup' AS kind, create_time AS created_at, CAST(ROUND(CASE WHEN payment_provider = 'creem' OR (payment_provider = '' AND payment_method = 'creem') THEN amount WHEN payment_provider = 'stripe' OR (payment_provider = '' AND payment_method = 'stripe') THEN money * ? ELSE amount * ? END) AS `+integerType+`) AS quota, money, 0 AS count, trade_no, payment_method, status FROM top_ups WHERE user_id = ? AND create_time >= ? AND create_time < ?`)
		args = append(args, common.QuotaPerUnit, common.QuotaPerUnit, userId, start, end)
	}
	if kind == "all" || kind == "redemption" {
		// Include soft-deleted codes so cleaning inventory does not erase wallet history.
		queries = append(queries, `SELECT id, 'redemption' AS kind, redeemed_time AS created_at, quota, 0 AS money, 0 AS count, '' AS trade_no, '' AS payment_method, 'success' AS status FROM redemptions WHERE used_user_id = ? AND redeemed_time >= ? AND redeemed_time < ?`)
		args = append(args, userId, start, end)
	}
	if kind == "all" || kind == "consumption" {
		// Integer modulo is portable across SQLite, PostgreSQL and MySQL. UTC+8 days.
		day := `(created_at - ((created_at + 28800) % 86400))`
		queries = append(queries, `SELECT 0 AS id, 'consumption' AS kind, `+day+` AS created_at, SUM(quota) AS quota, 0 AS money, SUM(count) AS count, '' AS trade_no, '' AS payment_method, 'success' AS status FROM quota_data WHERE user_id = ? AND created_at >= ? AND created_at < ? GROUP BY `+day)
		args = append(args, userId, start, end)
	}
	rows := []WalletLog{}
	if len(queries) > 0 {
		sqlOffset := offset
		if kind == "all" {
			sqlOffset = 0
		}
		args = append(args, limit, sqlOffset)
		if err := DB.Raw(`SELECT * FROM (`+strings.Join(queries, " UNION ALL ")+`) AS wallet_logs ORDER BY created_at DESC, kind ASC, id DESC LIMIT ? OFFSET ?`, args...).Scan(&rows).Error; err != nil {
			return nil, false, err
		}
	}
	if kind == "all" || kind == "adjustment" {
		var logs []Log
		q := LOG_DB.Select("id, created_at, other").Where("user_id = ? AND type = ? AND created_at >= ? AND created_at < ?", userId, LogTypeTopup, start, end).
			Where(`other LIKE ? OR other LIKE ? OR other LIKE ?`, `%"action":"user.quota_add"%`, `%"action":"user.quota_subtract"%`, `%"action":"user.quota_override"%`).Order("created_at DESC, id DESC").Limit(limit)
		if kind == "adjustment" {
			q = q.Offset(offset)
		}
		if err := q.Find(&logs).Error; err != nil {
			return nil, false, err
		}
		for _, log := range logs {
			var data struct {
				Op *struct {
					Action string `json:"action"`
					Params struct {
						From *int64 `json:"from"`
						To   *int64 `json:"to"`
					} `json:"params"`
				} `json:"op"`
			}
			if json.Unmarshal([]byte(log.Other), &data) != nil || data.Op == nil || data.Op.Params.From == nil || data.Op.Params.To == nil {
				continue
			}
			mode := strings.TrimPrefix(data.Op.Action, "user.quota_")
			if mode != "add" && mode != "subtract" && mode != "override" {
				continue
			}
			rows = append(rows, WalletLog{Id: log.Id, Kind: "adjustment", CreatedAt: log.CreatedAt, Quota: *data.Op.Params.To - *data.Op.Params.From, BalanceAfter: data.Op.Params.To, AdjustmentMode: mode, Status: "success"})
		}
		sort.Slice(rows, func(i, j int) bool {
			if rows[i].CreatedAt != rows[j].CreatedAt {
				return rows[i].CreatedAt > rows[j].CreatedAt
			}
			if rows[i].Kind != rows[j].Kind {
				return rows[i].Kind < rows[j].Kind
			}
			return rows[i].Id > rows[j].Id
		})
		if kind == "all" {
			if offset >= len(rows) {
				rows = []WalletLog{}
			} else {
				rows = rows[offset:]
			}
		}
	}
	more := len(rows) > pageSize
	if more {
		rows = rows[:pageSize]
	}
	if kind == "all" || kind == "consumption" {
		var snapshots []WalletDailyBalanceSnapshot
		if err := DB.Where("user_id = ? AND day >= ? AND day < ?", userId, start, end).Find(&snapshots).Error; err != nil {
			return nil, false, err
		}
		byDay := make(map[int64]WalletDailyBalanceSnapshot, len(snapshots))
		for _, snapshot := range snapshots {
			byDay[snapshot.Day] = snapshot
		}
		for i := range rows {
			if rows[i].Kind == "consumption" {
				if snapshot, ok := byDay[rows[i].CreatedAt]; ok {
					balance := snapshot.Balance
					rows[i].BalanceAfter = &balance
					rows[i].SnapshotAt = snapshot.CapturedAt
				}
			}
		}
	}
	return rows, more, nil
}

// Partial index keeps ordinary consumption writes out of wallet query maintenance.
func migrateWalletAdjustmentIndex() error {
	if name := LOG_DB.Dialector.Name(); name == "postgres" || name == "sqlite" {
		return LOG_DB.Exec("CREATE INDEX IF NOT EXISTS idx_wallet_adjustment_user_time ON logs (user_id, created_at, id) WHERE type = 1").Error
	}
	return nil
}
