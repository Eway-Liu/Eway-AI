package model

import "time"

// One immutable midnight snapshot per user and Beijing calendar day.
type WalletDailyBalanceSnapshot struct {
	UserID     int   `gorm:"primaryKey;autoIncrement:false"`
	Day        int64 `gorm:"primaryKey;autoIncrement:false"`
	Balance    int64
	CapturedAt int64
}

var walletTimezone = time.FixedZone("UTC+8", 8*60*60)

func NextWalletDailyBalanceSnapshot(now time.Time) time.Time {
	local := now.In(walletTimezone)
	return time.Date(local.Year(), local.Month(), local.Day()+1, 0, 0, 0, 0, walletTimezone)
}

// Late or missed collections stay absent rather than fabricating historical balances.
func RecordWalletDailyBalanceSnapshots(now time.Time) error {
	local := now.In(walletTimezone)
	midnight := time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, walletTimezone)
	if now.Sub(midnight) < 0 || now.Sub(midnight) >= 2*time.Minute {
		return nil
	}
	suffix := " ON CONFLICT (user_id, day) DO NOTHING"
	if DB.Dialector.Name() == "mysql" {
		suffix = " ON DUPLICATE KEY UPDATE balance = wallet_daily_balance_snapshots.balance"
	}
	return DB.Exec(`INSERT INTO wallet_daily_balance_snapshots (user_id, day, balance, captured_at) SELECT id, ?, quota, ? FROM users WHERE deleted_at IS NULL`+suffix, midnight.Unix()-86400, now.Unix()).Error
}
