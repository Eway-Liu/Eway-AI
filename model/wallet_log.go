package model

import (
	"slices"
	"sort"
	"strconv"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"gorm.io/gorm/clause"
)

// WalletLog deliberately excludes redemption keys and other users' information.
type WalletLog struct {
	Id                int     `json:"id"`
	Kind              string  `json:"kind"`
	CreatedAt         int64   `json:"created_at"`
	Quota             int64   `json:"quota"`
	Money             float64 `json:"money"`
	Count             int64   `json:"count"`
	TradeNo           string  `json:"trade_no"`
	PaymentMethod     string  `json:"payment_method"`
	Status            string  `json:"status"`
	BalanceAfter      *int64  `json:"balance_after"`
	SnapshotAt        int64   `json:"snapshot_at"`
	AdjustmentMode    string  `json:"adjustment_mode"`
	DisplayAmount     string  `json:"display_amount,omitempty"`
	AmountUnavailable bool    `json:"amount_unavailable,omitempty"`
}

var walletBalanceKinds = []string{"adjustment", "rebate", "signup_bonus", "invitation_bonus", "checkin", "transfer", "subscription", "refund", "balance_change"}
var walletOtherKinds = []string{"topup", "signup_bonus", "invitation_bonus", "transfer", "subscription", "refund", "balance_change"}

func IsWalletLogKind(kind string) bool {
	return kind == "all" || kind == "other" || kind == "topup" || kind == "redemption" || kind == "consumption" || slices.Contains(walletBalanceKinds, kind)
}

func GetWalletLogs(userId int, start, end int64, kind string, page, pageSize int) ([]WalletLog, bool, error) {
	offset := (page - 1) * pageSize
	limit := pageSize + 1
	mergeSources := kind == "all" || kind == "other"
	if mergeSources {
		limit += offset
	}
	queries := []string{}
	args := []any{}
	if mergeSources || kind == "topup" {
		integerType := "BIGINT"
		if DB.Dialector.Name() == "mysql" {
			integerType = "SIGNED"
		}
		queries = append(queries, `SELECT id, 'topup' AS kind, create_time AS created_at, CAST(ROUND(CASE WHEN payment_provider = 'creem' OR (payment_provider = '' AND payment_method = 'creem') THEN amount WHEN payment_provider = 'stripe' OR (payment_provider = '' AND payment_method = 'stripe') THEN money * ? ELSE amount * ? END) AS `+integerType+`) AS quota,
			money, 0 AS count, trade_no, payment_method, status, balance_after,
			CASE WHEN balance_after IS NOT NULL THEN complete_time ELSE 0 END AS snapshot_at
			FROM ? WHERE user_id = ? AND create_time >= ? AND create_time < ?`)
		args = append(args, common.QuotaPerUnit, common.QuotaPerUnit, clause.Table{Name: DB.NamingStrategy.TableName("top_ups")}, userId, start, end)
	}
	if kind == "all" || kind == "redemption" {
		// Include soft-deleted codes so cleaning inventory does not erase wallet history.
		queries = append(queries, `SELECT id, 'redemption' AS kind, redeemed_time AS created_at, quota, 0 AS money, 0 AS count, '' AS trade_no, '' AS payment_method, 'success' AS status, NULL AS balance_after, 0 AS snapshot_at FROM ? WHERE used_user_id = ? AND redeemed_time >= ? AND redeemed_time < ?`)
		args = append(args, clause.Table{Name: DB.NamingStrategy.TableName("redemptions")}, userId, start, end)
	}
	if kind == "all" || kind == "consumption" {
		// Integer modulo is portable across SQLite, PostgreSQL and MySQL. UTC+8 days.
		day := `(created_at - ((created_at + 28800) % 86400))`
		queries = append(queries, `SELECT 0 AS id, 'consumption' AS kind, `+day+` AS created_at, SUM(quota) AS quota, 0 AS money, SUM(count) AS count, '' AS trade_no, '' AS payment_method, 'success' AS status, NULL AS balance_after, 0 AS snapshot_at FROM ? WHERE user_id = ? AND created_at >= ? AND created_at < ? GROUP BY `+day)
		args = append(args, clause.Table{Name: DB.NamingStrategy.TableName("quota_data")}, userId, start, end)
	}
	rows := []WalletLog{}
	if len(queries) > 0 {
		sqlOffset := offset
		if mergeSources {
			sqlOffset = 0
		}
		args = append(args, limit, sqlOffset)
		if err := DB.Raw(`SELECT * FROM (`+strings.Join(queries, " UNION ALL ")+`) AS wallet_logs ORDER BY created_at DESC, kind ASC, id DESC LIMIT ? OFFSET ?`, args...).Scan(&rows).Error; err != nil {
			return nil, false, err
		}
	}
	if mergeSources || slices.Contains(walletBalanceKinds, kind) {
		changes, err := getWalletBalanceLogs(userId, start, end, kind, offset+pageSize+1)
		if err != nil {
			return nil, false, err
		}
		rows = append(rows, changes...)
		sort.Slice(rows, func(i, j int) bool {
			if rows[i].CreatedAt != rows[j].CreatedAt {
				return rows[i].CreatedAt > rows[j].CreatedAt
			}
			if rows[i].Kind != rows[j].Kind {
				return rows[i].Kind < rows[j].Kind
			}
			return rows[i].Id > rows[j].Id
		})
		if offset >= len(rows) {
			rows = []WalletLog{}
		} else {
			rows = rows[offset:]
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

var walletMessageKinds = []struct{ key, kind string }{
	{"Referral rebate {{quota}} from user {{user_id}} redeeming code ID {{id}} at {{percent}}%", "rebate"},
	{"Referral rebate {{quota}} from user {{user_id}} topping up with order ID {{id}} at {{percent}}%", "rebate"},
	{"New user sign-up bonus {{quota}}", "signup_bonus"},
	{"Invitation code bonus {{quota}}", "invitation_bonus"},
	{"Daily check-in, received {{quota}}", "checkin"},
	{"Invitation rewards transferred to balance: {{quota}}", "transfer"},
	{"Subscription purchased with balance, plan: {{plan}}, payment amount: {{amount}}, quota deducted: {{quota}}", "subscription"},
}

// Read past unrelated or malformed logs before paginating valid balance changes.
func getWalletBalanceLogs(userId int, start, end int64, kind string, limit int) ([]WalletLog, error) {
	rows := []WalletLog{}
	types := []int{LogTypeTopup, LogTypeSystem, LogTypeRefund}
	switch kind {
	case "adjustment", "subscription":
		types = []int{LogTypeTopup}
	case "rebate", "signup_bonus", "invitation_bonus", "checkin", "transfer":
		types = []int{LogTypeSystem}
	case "refund":
		types = []int{LogTypeRefund}
	}
	for offset := 0; ; {
		var logs []Log
		query := LOG_DB.Select("id, user_id, created_at, type, quota, content, other").
			Where("user_id = ? AND type IN ? AND created_at >= ? AND created_at < ?", userId, types, start, end).
			Order("created_at DESC, id DESC").Offset(offset).Limit(200)
		if err := query.Find(&logs).Error; err != nil {
			return nil, err
		}
		for _, log := range logs {
			// Include timestamp ties before the merged list is ordered by kind.
			if len(rows) >= limit && log.CreatedAt < rows[limit-1].CreatedAt {
				return rows, nil
			}
			row, err := walletBalanceLog(log)
			if err != nil {
				return nil, err
			}
			if row == nil {
				continue
			}
			if kind == "other" && !slices.Contains(walletOtherKinds, row.Kind) {
				continue
			}
			if kind != "all" && kind != "other" && row.Kind != kind {
				continue
			}
			rows = append(rows, *row)
		}
		if len(logs) < 200 {
			return rows, nil
		}
		offset += len(logs)
	}
}

func walletBalanceLog(log Log) (*WalletLog, error) {
	var data struct {
		BillingSource string `json:"billing_source"`
		TaskID        string `json:"task_id"`
		Parts         []struct {
			Key    string `json:"key"`
			Params struct {
				Quota common.RawMessage `json:"quota"`
			} `json:"params"`
		} `json:"content_parts"`
		Op *struct {
			Action string `json:"action"`
			Params struct {
				From *int64 `json:"from"`
				To   *int64 `json:"to"`
			} `json:"params"`
		} `json:"op"`
	}
	// Only allowlisted financial fields reach the wallet response.
	_ = common.UnmarshalJsonStr(log.Other, &data)
	row := &WalletLog{Id: log.Id, CreatedAt: log.CreatedAt, Status: common.TopUpStatusSuccess}
	if log.Type == LogTypeTopup && data.Op != nil {
		mode := strings.TrimPrefix(data.Op.Action, "user.quota_")
		if !slices.Contains([]string{"add", "subtract", "override"}, mode) || data.Op.Params.From == nil || data.Op.Params.To == nil {
			return nil, nil
		}
		from, to := *data.Op.Params.From, *data.Op.Params.To
		if from < -common.MaxWalletQuota || from > common.MaxWalletQuota || to < -common.MaxWalletQuota || to > common.MaxWalletQuota || from == to {
			return nil, nil
		}
		row.Kind, row.Quota, row.BalanceAfter, row.AdjustmentMode = "adjustment", to-from, data.Op.Params.To, mode
		return row, nil
	}
	if log.Type == LogTypeRefund {
		if log.Quota <= 0 || data.BillingSource == "subscription" {
			return nil, nil
		}
		if data.BillingSource == "" {
			// Older task logs omitted the source; consult the owning user's task.
			var tasks []Task
			if err := DB.Select("private_data").Where("user_id = ? AND task_id = ?", log.UserId, data.TaskID).Limit(1).Find(&tasks).Error; err != nil {
				return nil, err
			}
			if len(tasks) > 0 && tasks[0].PrivateData.BillingSource == "subscription" && tasks[0].PrivateData.SubscriptionId > 0 {
				return nil, nil
			}
			if len(tasks) == 0 {
				var count int64
				if err := DB.Model(&Midjourney{}).Where("user_id = ? AND mj_id = ?", log.UserId, data.TaskID).Count(&count).Error; err != nil {
					return nil, err
				}
				// A pruned task cannot establish which balance received the refund.
				if count == 0 {
					return nil, nil
				}
			}
		}
		row.Kind, row.Quota = "refund", int64(log.Quota)
		return row, nil
	}
	for _, message := range walletMessageKinds {
		var quota common.RawMessage
		for _, part := range data.Parts {
			if part.Key == message.key {
				row.Kind, quota = message.kind, part.Params.Quota
				break
			}
		}
		if row.Kind == "" {
			if message.kind == "subscription" && strings.HasPrefix(log.Content, "Subscription purchased with balance, plan: ") {
				_, amount, ok := strings.Cut(log.Content, ", quota deducted: ")
				if ok {
					parsed, err := strconv.ParseInt(amount, 10, 64)
					if err == nil && parsed > 0 && parsed <= common.MaxWalletQuota {
						row.Kind, row.Quota = "subscription", -parsed
						return row, nil
					}
				}
			}
			prefix, suffix, _ := strings.Cut(message.key, "{{quota}}")
			amount, ok := strings.CutPrefix(log.Content, prefix)
			if !ok {
				continue
			}
			if suffix != "" {
				suffix, _, _ = strings.Cut(suffix, "{{")
				amount, _, ok = strings.Cut(amount, suffix)
				if !ok {
					continue
				}
			}
			row.Kind, row.DisplayAmount = message.kind, amount
		} else if common.Unmarshal(quota, &row.Quota) != nil {
			_ = common.Unmarshal(quota, &row.DisplayAmount)
		}
		if row.Kind == "subscription" {
			if row.Quota <= 0 || row.Quota > common.MaxWalletQuota {
				return nil, nil
			}
			row.Quota = -row.Quota
		}
		// Historical formatted amounts retain the currency and rate at recording time.
		row.AmountUnavailable = row.Quota == 0 && row.DisplayAmount == ""
		return row, nil
	}
	if log.Quota != 0 {
		row.Kind, row.Quota = "balance_change", int64(log.Quota)
		return row, nil
	}
	return nil, nil
}

// Partial index keeps ordinary consumption writes out of wallet query maintenance.
func migrateWalletAdjustmentIndex() error {
	if name := LOG_DB.Dialector.Name(); name == "postgres" || name == "sqlite" {
		return LOG_DB.Exec("CREATE INDEX IF NOT EXISTS idx_wallet_adjustment_user_time ON logs (user_id, created_at, id) WHERE type = 1").Error
	}
	return nil
}
