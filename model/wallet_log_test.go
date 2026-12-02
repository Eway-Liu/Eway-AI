package model

import (
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

func TestWalletBalanceChangesDatabaseMatrix(t *testing.T) {
	for _, engine := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(engine, func(t *testing.T) {
			var mainDriver, logDriver gorm.Dialector
			switch engine {
			case "sqlite":
				mainDriver, logDriver = sqlite.Open(t.TempDir()+"/main.db"), sqlite.Open(t.TempDir()+"/logs.db")
			case "mysql":
				if os.Getenv("TEST_MYSQL_DSN") == "" || os.Getenv("TEST_MYSQL_LOG_DSN") == "" {
					t.Skip("TEST_MYSQL_DSN and TEST_MYSQL_LOG_DSN not configured")
				}
				mainDriver, logDriver = mysql.Open(os.Getenv("TEST_MYSQL_DSN")), mysql.Open(os.Getenv("TEST_MYSQL_LOG_DSN"))
			case "postgres":
				if os.Getenv("TEST_POSTGRES_DSN") == "" || os.Getenv("TEST_POSTGRES_LOG_DSN") == "" {
					t.Skip("TEST_POSTGRES_DSN and TEST_POSTGRES_LOG_DSN not configured")
				}
				mainDriver = postgres.New(postgres.Config{DSN: os.Getenv("TEST_POSTGRES_DSN"), PreferSimpleProtocol: true})
				logDriver = postgres.New(postgres.Config{DSN: os.Getenv("TEST_POSTGRES_LOG_DSN"), PreferSimpleProtocol: true})
			}
			prefix := fmt.Sprintf("wallet_%d_", time.Now().UnixNano())
			if engine == "sqlite" {
				prefix = ""
			}
			db, err := gorm.Open(mainDriver, &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: prefix}})
			require.NoError(t, err)
			logDB, err := gorm.Open(logDriver, &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: prefix}})
			require.NoError(t, err)
			oldDB, oldLogDB := DB, LOG_DB
			oldMain, oldLog := common.MainDatabaseType(), common.LogDatabaseType()
			oldRedis, oldBatch := common.RedisEnabled, common.BatchUpdateEnabled
			DB, LOG_DB, common.RedisEnabled, common.BatchUpdateEnabled = db, logDB, false, false
			common.SetDatabaseTypes(common.DatabaseType(engine), common.DatabaseType(engine))
			initCol()
			t.Cleanup(func() {
				assert.NoError(t, db.Migrator().DropTable(&TopUp{}, &Redemption{}, &QuotaData{}, &WalletDailyBalanceSnapshot{}, &User{}, &Task{}, &Midjourney{}, &QuotaWarningState{}))
				assert.NoError(t, logDB.Migrator().DropTable(&Log{}))
				for _, connection := range []*gorm.DB{db, logDB} {
					sqlDB, err := connection.DB()
					require.NoError(t, err)
					assert.NoError(t, sqlDB.Close())
				}
				DB, LOG_DB = oldDB, oldLogDB
				common.RedisEnabled, common.BatchUpdateEnabled = oldRedis, oldBatch
				common.SetDatabaseTypes(oldMain, oldLog)
				initCol()
			})
			require.NoError(t, db.AutoMigrate(&TopUp{}, &Redemption{}, &QuotaData{}, &WalletDailyBalanceSnapshot{}, &User{}, &Task{}, &Midjourney{}, &QuotaWarningState{}))
			require.NoError(t, logDB.AutoMigrate(&Log{}))
			// Raw SQL wallet unions must also honor the configured GORM table names.
			require.NoError(t, db.Create(&TopUp{UserId: 1, Amount: 1, TradeNo: "wallet-order", CreateTime: 100000, Status: "success"}).Error)
			code := Redemption{Key: "private-redemption-code", UsedUserId: 1, Quota: 500000, RedeemedTime: 100100, Status: 3}
			require.NoError(t, db.Create(&code).Error)
			require.NoError(t, db.Delete(&code).Error)
			require.NoError(t, db.Create(&Task{TaskID: "legacy-subscription-refund", UserId: 1, PrivateData: TaskPrivateData{BillingSource: "subscription", SubscriptionId: 7}}).Error)
			for _, row := range []Log{
				{UserId: 1, Type: LogTypeSystem, CreatedAt: 100200, Content: "Referral rebate ＄1.000000 from user 44 redeeming code ID 134 at 5%", Other: `{"content_parts":[{"key":"Referral rebate {{quota}} from user {{user_id}} redeeming code ID {{id}} at {{percent}}%","params":{"quota":"＄1.000000","user_id":44,"id":134,"percent":5}}],"admin_info":{"key":"private-admin-secret"}}`},
				{UserId: 1, Type: LogTypeSystem, CreatedAt: 100300, Other: `{"content_parts":[{"key":"New user sign-up bonus {{quota}}","params":{"quota":"¥1.400000"}}]}`},
				{UserId: 1, Type: LogTypeSystem, CreatedAt: 100400, Other: `{"content_parts":[{"key":"Invitation code bonus {{quota}}","params":{"quota":"1000"}}]}`},
				{UserId: 1, Type: LogTypeSystem, CreatedAt: 100500, Content: "Daily check-in, received ＄0.100000"},
				{UserId: 1, Type: LogTypeSystem, CreatedAt: 100600, Other: `{"content_parts":[{"key":"Invitation rewards transferred to balance: {{quota}}","params":{"quota":500000}}]}`},
				{UserId: 1, Type: LogTypeTopup, CreatedAt: 100700, Other: `{"content_parts":[{"key":"Subscription purchased with balance, plan: {{plan}}, payment amount: {{amount}}, quota deducted: {{quota}}","params":{"quota":250000,"plan":"private-plan-details"}}]}`},
				{UserId: 1, Type: LogTypeRefund, CreatedAt: 100800, Quota: 50, Other: `{"billing_source":"wallet","reason":"private-upstream-error","task_id":"private-task-id"}`},
				{UserId: 1, Type: LogTypeTopup, CreatedAt: 100900, Other: `{"op":{"action":"user.quota_subtract","params":{"from":100,"to":70}},"admin_info":{"username":"private-admin"}}`},
				{UserId: 1, Type: LogTypeSystem, CreatedAt: 101000, Quota: 27},
				{UserId: 2, Type: LogTypeSystem, CreatedAt: 101100, Quota: 999},
				{UserId: 1, Type: LogTypeRefund, CreatedAt: 101200, Quota: 999, Other: `{"billing_source":"subscription"}`},
				{UserId: 1, Type: LogTypeTopup, CreatedAt: 101300, Other: `{"op":{"action":"user.quota_override","params":{"from":70,"to":70}}}`},
				{UserId: 1, Type: LogTypeSystem, CreatedAt: 101400, Content: "Profile updated"},
				{UserId: 1, Type: LogTypeTopup, CreatedAt: 101500, Other: `{"op":{"action":"user.quota_add","params":{"from":0}}}`},
				{UserId: 1, Type: LogTypeRefund, CreatedAt: 101600, Quota: 999, Other: `{"task_id":"legacy-subscription-refund"}`},
				{UserId: 1, Type: LogTypeSystem, CreatedAt: 200000, Quota: 999},
			} {
				require.NoError(t, logDB.Create(&row).Error)
			}
			rows, more, err := GetWalletLogs(1, 100000, 102000, "all", 1, 20)
			require.NoError(t, err)
			assert.False(t, more)
			require.Len(t, rows, 11)
			kinds := make([]string, len(rows))
			for i := range rows {
				kinds[i] = rows[i].Kind
			}
			assert.Equal(t, []string{"balance_change", "adjustment", "refund", "subscription", "transfer", "checkin", "invitation_bonus", "signup_bonus", "rebate", "redemption", "topup"}, kinds)
			assert.EqualValues(t, -30, rows[1].Quota)
			assert.EqualValues(t, 50, rows[2].Quota)
			assert.EqualValues(t, -250000, rows[3].Quota)
			encoded, err := common.Marshal(rows)
			require.NoError(t, err)
			assert.Contains(t, string(encoded), "＄1.000000")
			assert.Contains(t, string(encoded), "¥1.400000", "historical currency must not be converted at today's rate")
			assert.NotContains(t, string(encoded), "private-")
			assert.NotContains(t, string(encoded), "user_id")
			for page := 1; page <= 4; page++ {
				pageRows, hasMore, err := GetWalletLogs(1, 100000, 102000, "all", page, 3)
				require.NoError(t, err)
				assert.Equal(t, page < 4, hasMore)
				assert.Equal(t, rows[(page-1)*3:min(page*3, len(rows))], pageRows)
			}
			for _, kind := range kinds {
				filtered, _, err := GetWalletLogs(1, 100000, 102000, kind, 1, 20)
				require.NoError(t, err)
				require.Len(t, filtered, 1, kind)
				assert.Equal(t, kind, filtered[0].Kind)
			}
			otherRows, more, err := GetWalletLogs(1, 100000, 102000, "other", 1, 20)
			require.NoError(t, err)
			assert.False(t, more)
			require.Len(t, otherRows, 7)
			assert.Equal(t, []WalletLog{rows[0], rows[2], rows[3], rows[4], rows[6], rows[7], rows[10]}, otherRows)
			for page := 1; page <= 3; page++ {
				pageRows, hasMore, err := GetWalletLogs(1, 100000, 102000, "other", page, 3)
				require.NoError(t, err)
				assert.Equal(t, page < 3, hasMore)
				assert.Equal(t, otherRows[(page-1)*3:min(page*3, len(otherRows))], pageRows)
			}
			t.Run("timestamp ties keep merged pagination stable", func(t *testing.T) {
				for _, row := range []Log{
					{UserId: 77, Type: LogTypeTopup, CreatedAt: 100000, Other: `{"op":{"action":"user.quota_add","params":{"from":0,"to":10}}}`},
					{UserId: 77, Type: LogTypeSystem, CreatedAt: 100000, Content: "Referral rebate $1 from user 44 redeeming code ID 134 at 5%"},
					{UserId: 77, Type: LogTypeSystem, CreatedAt: 100000, Other: `{"content_parts":[{"key":"Invitation rewards transferred to balance: {{quota}}","params":{"quota":10}}]}`},
				} {
					require.NoError(t, logDB.Create(&row).Error)
				}
				for i, kind := range []string{"adjustment", "rebate", "transfer"} {
					pageRows, more, err := GetWalletLogs(77, 100000, 102000, "all", i+1, 1)
					require.NoError(t, err)
					require.Len(t, pageRows, 1)
					assert.Equal(t, kind, pageRows[0].Kind)
					assert.Equal(t, i < 2, more)
				}
			})
			t.Run("committed reward transfers are logged once", func(t *testing.T) {
				user := User{Username: "wallet-transfer", AffCode: "wallet-transfer", Quota: 20, AffQuota: 500000}
				require.NoError(t, db.Create(&user).Error)
				start := common.GetTimestamp()
				require.Error(t, user.TransferAffQuotaToQuota(500001))
				require.NoError(t, user.TransferAffQuotaToQuota(500000))
				changes, _, err := GetWalletLogs(user.Id, start, common.GetTimestamp()+1, "transfer", 1, 20)
				require.NoError(t, err)
				require.Len(t, changes, 1)
				assert.EqualValues(t, 500000, changes[0].Quota)
				require.NoError(t, db.First(&user, user.Id).Error)
				assert.Equal(t, 500020, user.Quota)
				assert.Zero(t, user.AffQuota)
			})
			t.Run("settled online orders keep their own post-credit balance", func(t *testing.T) {
				user := User{Username: "wallet-online", AffCode: "wallet-online", Quota: 50}
				require.NoError(t, db.Create(&user).Error)
				start := common.GetTimestamp()
				for i, status := range []string{common.TopUpStatusPending, common.TopUpStatusPending, common.TopUpStatusFailed} {
					require.NoError(t, db.Create(&TopUp{
						UserId: user.Id, Amount: 1, TradeNo: fmt.Sprintf("wallet-online-%d", i),
						CreateTime: start + int64(i), Status: status,
						PaymentProvider: PaymentProviderEpay, PaymentMethod: "alipay",
					}).Error)
				}
				_, err := RechargeEpay("wallet-online-0", "alipay", "127.0.0.1")
				require.NoError(t, err)
				require.NoError(t, ManualCompleteTopUp("wallet-online-1", "127.0.0.1"))
				repeated, err := RechargeEpay("wallet-online-0", "alipay", "127.0.0.1")
				require.NoError(t, err)
				assert.True(t, repeated)
				require.ErrorIs(t, UpdatePendingTopUpStatus("wallet-online-0", PaymentProviderEpay, common.TopUpStatusFailed), ErrTopUpStatusInvalid)

				for _, kind := range []string{"topup", "all"} {
					changes, _, err := GetWalletLogs(user.Id, start, start+3, kind, 1, 20)
					require.NoError(t, err)
					require.Len(t, changes, 3)
					assert.Equal(t, common.TopUpStatusFailed, changes[0].Status)
					assert.Nil(t, changes[0].BalanceAfter)
					for i, want := range []int64{1000050, 500050} {
						row := changes[i+1]
						require.NotNil(t, row.BalanceAfter)
						assert.Equal(t, want, *row.BalanceAfter)
						assert.Positive(t, row.SnapshotAt)
					}
				}
			})
		})
	}
}

func TestWalletLogsFilterPaginateAndHideSecrets(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	require.NoError(t, DB.Exec("DELETE FROM redemptions").Error)
	t.Cleanup(func() { DB.Exec("DELETE FROM redemptions") })
	require.NoError(t, DB.Create(&TopUp{UserId: 1, Amount: 3, Money: 5, TradeNo: "wallet-order", PaymentMethod: "alipay", Status: "success", CreateTime: 100000}).Error)
	r := Redemption{Key: "wallet-secret-code", UsedUserId: 1, Quota: 250000, RedeemedTime: 100100, Status: 3}
	require.NoError(t, DB.Create(&r).Error)
	require.NoError(t, DB.Delete(&r).Error) // history must survive soft deletion
	require.NoError(t, DB.Create(&Redemption{Key: "other-user", UsedUserId: 2, Quota: 900000, RedeemedTime: 100200, Status: 3}).Error)
	rows, more, err := GetWalletLogs(1, 57600, 230400, "all", 1, 1)
	require.NoError(t, err)
	require.True(t, more)
	require.Len(t, rows, 1)
	require.Equal(t, "redemption", rows[0].Kind)
	encoded, err := common.Marshal(rows)
	require.NoError(t, err)
	require.NotContains(t, string(encoded), "wallet-secret-code")
	rows, more, err = GetWalletLogs(1, 57600, 230400, "all", 2, 1)
	require.NoError(t, err)
	require.False(t, more)
	require.Equal(t, "topup", rows[0].Kind)
	require.EqualValues(t, 1500000, rows[0].Quota)
	rows, _, err = GetWalletLogs(1, 100101, 230400, "redemption", 1, 20)
	require.NoError(t, err)
	require.Empty(t, rows)
}

func TestWalletDailyConsumptionUsesBeijingDaysAndUserScope(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	for _, row := range []QuotaData{
		{UserID: 1, CreatedAt: 140400, Quota: 10, Count: 1}, // 23:00 Beijing
		{UserID: 1, CreatedAt: 144000, Quota: 20, Count: 2}, // next midnight
		{UserID: 1, CreatedAt: 147600, Quota: 30, Count: 3},
		{UserID: 2, CreatedAt: 144000, Quota: 999, Count: 9},
	} {
		require.NoError(t, DB.Create(&row).Error)
	}
	rows, more, err := GetWalletLogs(1, 57600, 230400, "consumption", 1, 20)
	require.NoError(t, err)
	require.False(t, more)
	require.Len(t, rows, 2)
	require.EqualValues(t, 144000, rows[0].CreatedAt)
	require.EqualValues(t, 50, rows[0].Quota)
	require.EqualValues(t, 5, rows[0].Count)
	require.EqualValues(t, 57600, rows[1].CreatedAt)
	require.EqualValues(t, 10, rows[1].Quota)
}

func TestWalletOnlineQuotaMatchesProviderSettlement(t *testing.T) {
	truncateTables(t)
	for _, row := range []TopUp{
		{UserId: 1, Amount: 300, Money: 3, TradeNo: "wallet-stripe", PaymentMethod: "stripe", PaymentProvider: "stripe", CreateTime: 100000},
		{UserId: 1, Amount: 750000, Money: 2, TradeNo: "wallet-creem", PaymentMethod: "creem", PaymentProvider: "creem", CreateTime: 100001},
	} {
		require.NoError(t, DB.Create(&row).Error)
	}
	rows, _, err := GetWalletLogs(1, 57600, 230400, "topup", 1, 20)
	require.NoError(t, err)
	require.Len(t, rows, 2)
	require.EqualValues(t, 750000, rows[0].Quota)
	require.EqualValues(t, 1500000, rows[1].Quota)
}

func TestWalletStripeFractionalMoneyMatchesSettlementRounding(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.Create(&TopUp{UserId: 1, Amount: 201, Money: 2.01, TradeNo: "wallet-fraction", PaymentMethod: "stripe", PaymentProvider: "stripe", CreateTime: 100000}).Error)
	rows, _, err := GetWalletLogs(1, 57600, 230400, "topup", 1, 20)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.EqualValues(t, 1005000, rows[0].Quota)
}

func TestWalletAdministratorAdjustmentsAreScopedAndPaginated(t *testing.T) {
	require.NoError(t, migrateWalletAdjustmentIndex())
	truncateTables(t)
	for _, row := range []Log{
		{Id: 901, UserId: 1, CreatedAt: 100100, Type: LogTypeTopup, Other: `{"admin_info":{"username":"private-admin"},"op":{"action":"user.quota_subtract","params":{"from":1000000,"to":750000}}}`},
		{Id: 902, UserId: 2, CreatedAt: 100200, Type: LogTypeTopup, Other: `{"op":{"action":"user.quota_add","params":{"from":0,"to":999}}}`},
		{Id: 903, UserId: 1, CreatedAt: 100300, Type: LogTypeConsume, Other: `{"op":{"action":"user.quota_add","params":{"from":0,"to":999}}}`},
		{Id: 904, UserId: 1, CreatedAt: 100400, Type: LogTypeTopup, Other: `{"op":{"action":"user.quota_override","params":{"from":10,"to":12}}}`},
	} {
		require.NoError(t, DB.Create(&row).Error)
	}
	rows, more, err := GetWalletLogs(1, 57600, 230400, "adjustment", 1, 1)
	require.NoError(t, err)
	require.True(t, more)
	require.Len(t, rows, 1)
	require.EqualValues(t, 904, rows[0].Id)
	encoded, err := common.Marshal(rows)
	require.NoError(t, err)
	require.Contains(t, string(encoded), `"balance_after":12`)
	require.NotContains(t, string(encoded), "private-admin")
	rows, more, err = GetWalletLogs(1, 57600, 230400, "adjustment", 2, 1)
	require.NoError(t, err)
	require.False(t, more)
	require.Len(t, rows, 1)
	require.EqualValues(t, -250000, rows[0].Quota)
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	require.NoError(t, DB.Create(&TopUp{UserId: 1, Amount: 1, CreateTime: 100200, TradeNo: "merge-test", Status: "success"}).Error)
	rows, more, err = GetWalletLogs(1, 57600, 230400, "all", 2, 1)
	require.NoError(t, err)
	require.True(t, more)
	require.Len(t, rows, 1)
	require.Equal(t, "topup", rows[0].Kind)
}

func TestWalletDailySnapshotsAreImmutableAndSkipLateCollections(t *testing.T) {
	truncateTables(t)
	require.NoError(t, DB.Exec("DELETE FROM wallet_daily_balance_snapshots").Error)
	t.Cleanup(func() { DB.Exec("DELETE FROM wallet_daily_balance_snapshots") })
	require.NoError(t, DB.Create(&User{Id: 7801, Username: "wallet-snapshot", Quota: 123456}).Error)
	midnight := time.Date(2026, 10, 16, 0, 0, 0, 0, walletTimezone)
	require.Equal(t, midnight, NextWalletDailyBalanceSnapshot(midnight.Add(-time.Second)))
	require.NoError(t, RecordWalletDailyBalanceSnapshots(midnight.Add(3*time.Minute)))
	var count int64
	require.NoError(t, DB.Model(&WalletDailyBalanceSnapshot{}).Count(&count).Error)
	require.Zero(t, count)
	require.NoError(t, RecordWalletDailyBalanceSnapshots(midnight.Add(time.Second)))
	require.NoError(t, DB.Model(&User{}).Where("id = ?", 7801).Update("quota", 999).Error)
	require.NoError(t, RecordWalletDailyBalanceSnapshots(midnight.Add(10*time.Second)))
	var snapshot WalletDailyBalanceSnapshot
	require.NoError(t, DB.Where("user_id = ? AND day = ?", 7801, midnight.Unix()-86400).First(&snapshot).Error)
	require.EqualValues(t, 123456, snapshot.Balance)
	require.Equal(t, midnight.Unix()+1, snapshot.CapturedAt)
	require.NoError(t, DB.Create(&QuotaData{UserID: 7801, CreatedAt: midnight.Unix() - 3600, Quota: 100, Count: 1}).Error)
	rows, _, err := GetWalletLogs(7801, midnight.Unix()-86400, midnight.Unix(), "consumption", 1, 20)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.NotNil(t, rows[0].BalanceAfter)
	require.EqualValues(t, 123456, *rows[0].BalanceAfter)
}

func TestWalletSharedLogDatabaseCreatesAdjustmentIndex(t *testing.T) {
	t.Setenv("LOG_SQL_DSN", "")
	wasMaster := common.IsMasterNode
	common.IsMasterNode = true
	t.Cleanup(func() { common.IsMasterNode = wasMaster })
	require.NoError(t, DB.Exec("DROP INDEX IF EXISTS idx_wallet_adjustment_user_time").Error)
	require.NoError(t, InitLogDB())
	require.True(t, LOG_DB.Migrator().HasIndex(&Log{}, "idx_wallet_adjustment_user_time"))
}
