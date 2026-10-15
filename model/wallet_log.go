package model

import (
	"github.com/QuantumNous/new-api/common"
	"strings"
)

// WalletLog deliberately excludes redemption keys and other users' information.
type WalletLog struct {
	Id            int     `json:"id"`
	Kind          string  `json:"kind"`
	CreatedAt     int64   `json:"created_at"`
	Quota         int64   `json:"quota"`
	Money         float64 `json:"money"`
	Count         int64   `json:"count"`
	TradeNo       string  `json:"trade_no"`
	PaymentMethod string  `json:"payment_method"`
	Status        string  `json:"status"`
}

func GetWalletLogs(userId int, start, end int64, kind string, page, pageSize int) ([]WalletLog, bool, error) {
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
	args = append(args, pageSize+1, (page-1)*pageSize)
	// Fetch one extra row rather than counting all matching rows on every page.
	err := DB.Raw(`SELECT * FROM (`+strings.Join(queries, " UNION ALL ")+`) AS wallet_logs ORDER BY created_at DESC, kind ASC, id DESC LIMIT ? OFFSET ?`, args...).Scan(&rows).Error
	more := len(rows) > pageSize
	if more {
		rows = rows[:pageSize]
	}
	return rows, more, err
}
