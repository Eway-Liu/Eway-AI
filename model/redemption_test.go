package model

import (
	"fmt"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/glebarez/sqlite"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm/schema"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestSearchRedemptionsFiltersAndPaginates(t *testing.T) {
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
	t.Cleanup(func() {
		require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
	})

	now := common.GetTimestamp()
	redemptions := []Redemption{
		{Id: 1, Name: "alpha-active", Key: "00000000000000000000000000000001", Status: common.RedemptionCodeStatusEnabled, ExpiredTime: 0},
		{Id: 2, Name: "alpha-future", Key: "00000000000000000000000000000002", Status: common.RedemptionCodeStatusEnabled, ExpiredTime: now + 3600},
		{Id: 3, Name: "alpha-expired", Key: "00000000000000000000000000000003", Status: common.RedemptionCodeStatusEnabled, ExpiredTime: now - 10},
		{Id: 4, Name: "beta-disabled", Key: "00000000000000000000000000000004", Status: common.RedemptionCodeStatusDisabled, ExpiredTime: 0},
		{Id: 5, Name: "beta-used", Key: "00000000000000000000000000000005", Status: common.RedemptionCodeStatusUsed, ExpiredTime: 0},
	}
	require.NoError(t, DB.Create(&redemptions).Error)

	tests := []struct {
		name      string
		keyword   string
		status    string
		startIdx  int
		num       int
		wantTotal int64
		wantIds   []int
	}{
		{
			name:      "no filters returns all rows",
			num:       10,
			wantTotal: 5,
			wantIds:   []int{5, 4, 3, 2, 1},
		},
		{
			name:      "keyword filters by name prefix",
			keyword:   "alpha",
			num:       10,
			wantTotal: 3,
			wantIds:   []int{3, 2, 1},
		},
		{
			name:      "enabled status excludes expired rows",
			status:    "1",
			num:       10,
			wantTotal: 2,
			wantIds:   []int{2, 1},
		},
		{
			name:      "expired status returns enabled expired rows",
			status:    "expired",
			num:       10,
			wantTotal: 1,
			wantIds:   []int{3},
		},
		{
			name:      "disabled status",
			status:    "2",
			num:       10,
			wantTotal: 1,
			wantIds:   []int{4},
		},
		{
			name:      "used status",
			status:    "3",
			num:       10,
			wantTotal: 1,
			wantIds:   []int{5},
		},
		{
			name:      "pagination keeps unpaged total",
			startIdx:  1,
			num:       2,
			wantTotal: 5,
			wantIds:   []int{4, 3},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rows, total, err := SearchRedemptions(tt.keyword, tt.status, tt.startIdx, tt.num)
			require.NoError(t, err)
			assert.Equal(t, tt.wantTotal, total)
			gotIds := make([]int, 0, len(rows))
			for _, row := range rows {
				gotIds = append(gotIds, row.Id)
			}
			assert.Equal(t, tt.wantIds, gotIds)
		})
	}
}

func setupRedeemFixture(t *testing.T, quota int) (userId int, key string) {
	t.Helper()
	require.NoError(t, DB.AutoMigrate(&Redemption{}))
	require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
	t.Cleanup(func() {
		require.NoError(t, DB.Session(&gorm.Session{AllowGlobalUpdate: true}).Unscoped().Delete(&Redemption{}).Error)
		DB.Exec("DELETE FROM users")
		DB.Exec("DELETE FROM logs")
	})

	user := &User{Username: "redeem-user", Password: "password", Status: common.UserStatusEnabled, Quota: 0}
	require.NoError(t, DB.Create(user).Error)

	key = "10000000000000000000000000000001"
	redemption := &Redemption{
		Name:        "redeem-test",
		Key:         key,
		Status:      common.RedemptionCodeStatusEnabled,
		Quota:       quota,
		CreatedTime: common.GetTimestamp(),
	}
	require.NoError(t, DB.Create(redemption).Error)
	return user.Id, key
}

func TestRedeemCreditsQuotaExactlyOnce(t *testing.T) {
	userId, key := setupRedeemFixture(t, 500)

	quota, err := Redeem(key, userId)
	require.NoError(t, err)
	assert.Equal(t, 500, quota)

	var user User
	require.NoError(t, DB.First(&user, "id = ?", userId).Error)
	assert.Equal(t, 500, user.Quota)

	var redemption Redemption
	require.NoError(t, DB.First(&redemption, "name = ?", "redeem-test").Error)
	assert.Equal(t, common.RedemptionCodeStatusUsed, redemption.Status)
	assert.Equal(t, userId, redemption.UsedUserId)

	// Redeeming the same code again must fail and must not credit quota.
	_, err = Redeem(key, userId)
	require.Error(t, err)
	require.NoError(t, DB.First(&user, "id = ?", userId).Error)
	assert.Equal(t, 500, user.Quota)
}

func TestRedeemRejectsWalletOverflow(t *testing.T) {
	userId, key := setupRedeemFixture(t, 11)
	require.NoError(t, DB.Model(&User{}).Where("id = ?", userId).Update("quota", common.MaxWalletQuota-10).Error)

	_, err := Redeem(key, userId)
	require.ErrorIs(t, err, ErrRedeemFailed)

	var user User
	require.NoError(t, DB.First(&user, "id = ?", userId).Error)
	assert.Equal(t, common.MaxWalletQuota-10, user.Quota)

	var redemption Redemption
	require.NoError(t, DB.First(&redemption, "key = ?", key).Error)
	assert.Equal(t, common.RedemptionCodeStatusEnabled, redemption.Status)
}

func TestRedemptionQuotaRejectsWalletOverflow(t *testing.T) {
	setupRedeemFixture(t, 500)

	redemption := &Redemption{
		Name:        "overflow-redemption",
		Key:         "10000000000000000000000000000002",
		Status:      common.RedemptionCodeStatusEnabled,
		Quota:       common.MaxWalletQuota + 1,
		CreatedTime: common.GetTimestamp(),
	}
	require.Error(t, redemption.Insert())
}

// Exactly one of several concurrent redeems of the same code may win, and
// quota must be credited exactly once.
func TestRedeemConcurrentSingleSuccess(t *testing.T) {
	userId, key := setupRedeemFixture(t, 300)

	const goroutines = 5
	successes := make([]bool, goroutines)
	var wg sync.WaitGroup
	wg.Add(goroutines)
	for i := range goroutines {
		go func(idx int) {
			defer wg.Done()
			if _, err := Redeem(key, userId); err == nil {
				successes[idx] = true
			}
		}(i)
	}
	wg.Wait()

	successCount := 0
	for _, ok := range successes {
		if ok {
			successCount++
		}
	}
	assert.Equal(t, 1, successCount, "exactly one concurrent redeem should succeed")

	var user User
	require.NoError(t, DB.First(&user, "id = ?", userId).Error)
	assert.Equal(t, 300, user.Quota, "quota must be credited exactly once")
}

// Regressions: referral credit must be atomic, direct-only, and tied to a code.
func TestRedemptionReferral(t *testing.T) {
	for _, engine := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(engine, func(t *testing.T) {
			var dialector gorm.Dialector
			switch engine {
			case "sqlite":
				dialector = sqlite.Open(t.TempDir() + "/referral.db")
			case "mysql":
				dsn := os.Getenv("TEST_MYSQL_DSN")
				if dsn == "" {
					t.Skip("TEST_MYSQL_DSN not configured")
				}
				dialector = mysql.Open(dsn)
			case "postgres":
				dsn := os.Getenv("TEST_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("TEST_POSTGRES_DSN not configured")
				}
				dialector = postgres.New(postgres.Config{DSN: dsn, PreferSimpleProtocol: true})
			}
			db, err := gorm.Open(dialector, &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: fmt.Sprintf("ir_%d_", time.Now().UnixNano())}})
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			if engine == "sqlite" {
				sqlDB.SetMaxOpenConns(1)
			}
			oldDB, oldLogDB, oldRedis, oldBatch := DB, LOG_DB, common.RedisEnabled, common.BatchUpdateEnabled
			oldMain, oldLog := common.MainDatabaseType(), common.LogDatabaseType()
			oldPayment := *operation_setting.GetPaymentSetting()
			common.OptionMapRWMutex.Lock()
			if common.OptionMap == nil {
				common.OptionMap = map[string]string{}
			}
			oldRate := common.OptionMap["InviteRebatePercent"]
			common.OptionMapRWMutex.Unlock()
			if oldRate == "" {
				oldRate = "0"
			}
			types := map[string]common.DatabaseType{"sqlite": common.DatabaseTypeSQLite, "mysql": common.DatabaseTypeMySQL, "postgres": common.DatabaseTypePostgreSQL}
			common.SetDatabaseTypes(types[engine], types[engine])
			initCol()
			DB, LOG_DB, common.RedisEnabled, common.BatchUpdateEnabled = db, db, false, false
			payment := operation_setting.GetPaymentSetting()
			payment.ComplianceConfirmed = true
			payment.ComplianceTermsVersion = operation_setting.CurrentComplianceTermsVersion
			t.Cleanup(func() {
				require.NoError(t, db.Migrator().DropTable(&Redemption{}, &TopUp{}, &User{}, &Log{}, &QuotaWarningState{}))
				require.NoError(t, sqlDB.Close())
				DB, LOG_DB, common.RedisEnabled, common.BatchUpdateEnabled = oldDB, oldLogDB, oldRedis, oldBatch
				common.SetDatabaseTypes(oldMain, oldLog)
				initCol()
				*payment = oldPayment
				require.NoError(t, updateOptionMap("InviteRebatePercent", oldRate))
			})
			require.NoError(t, db.AutoMigrate(&User{}, &Log{}, &Redemption{}, &TopUp{}, &QuotaWarningState{}))
			for i, tc := range []struct {
				name, rate   string
				amount, want int
				mode         string
			}{
				{"direct only and duplicate", "10", 1000, 100, "duplicate"},
				{"concurrent code awards once", "10", 1000, 100, "concurrent"},
				{"full balance percentage", "100", 1000, 1000, ""},
				{"decimal rate rounds down in quota units", "12.5", 101, 12, ""},
				{"zero disables", "0", 1000, 0, ""},
				{"no inviter", "10", 1000, 0, "none"},
				{"self referral ignored", "10", 1000, 0, "self"},
				{"deleted inviter ignored", "10", 1000, 0, "deleted"},
				{"expired code no reward", "10", 1000, 0, "expired"},
				{"inviter overflow rolls back both credits", "10", 1000, 100, "overflow"},
				{"small credit rounds down to zero", "0.1", 1, 0, ""},
			} {
				t.Run(tc.name, func(t *testing.T) {
					require.NoError(t, updateOptionMap("InviteRebatePercent", tc.rate))
					a := User{Username: fmt.Sprintf("a%d", i), AffCode: fmt.Sprintf("a%d", i), Quota: 20}
					require.NoError(t, db.Create(&a).Error)
					b := User{Username: fmt.Sprintf("b%d", i), AffCode: fmt.Sprintf("b%d", i), Quota: 30, InviterId: a.Id, AffQuota: 7, AffHistoryQuota: 9}
					require.NoError(t, db.Create(&b).Error)
					c := User{Username: fmt.Sprintf("c%d", i), AffCode: fmt.Sprintf("c%d", i), Quota: 40, InviterId: b.Id}
					if tc.mode == "none" {
						c.InviterId = 0
					}
					require.NoError(t, db.Create(&c).Error)
					if tc.mode == "self" {
						require.NoError(t, db.Model(&c).Update("inviter_id", c.Id).Error)
					}
					if tc.mode == "deleted" {
						require.NoError(t, db.Delete(&b).Error)
					}
					beforeB := 30
					if tc.mode == "overflow" {
						beforeB = common.MaxWalletQuota - 50
						require.NoError(t, db.Model(&b).Update("quota", beforeB).Error)
					}
					code := Redemption{Key: fmt.Sprintf("%032d", i+100), Name: "referral", Status: common.RedemptionCodeStatusEnabled, Quota: tc.amount}
					if tc.mode == "expired" {
						code.ExpiredTime = common.GetTimestamp() - 1
					}
					require.NoError(t, db.Create(&code).Error)
					var amount int
					var err error
					if tc.mode == "concurrent" {
						var wg sync.WaitGroup
						successes := make([]bool, 4)
						for index := range successes {
							wg.Go(func() { _, callErr := Redeem(code.Key, c.Id); successes[index] = callErr == nil })
						}
						wg.Wait()
						count := 0
						for _, success := range successes {
							if success {
								count++
							}
						}
						require.Equal(t, 1, count)
						amount = tc.amount
					} else {
						amount, err = Redeem(code.Key, c.Id)
					}
					failed := tc.mode == "expired" || tc.mode == "overflow"
					if failed {
						require.Error(t, err)
					} else {
						require.NoError(t, err)
						assert.Equal(t, tc.amount, amount)
					}
					if tc.mode == "duplicate" {
						_, err = Redeem(code.Key, c.Id)
						require.Error(t, err)
					}
					require.NoError(t, db.First(&a, a.Id).Error)
					assert.Equal(t, 20, a.Quota, "upstream inviter must never get cascading credit")
					require.NoError(t, db.Unscoped().First(&b, b.Id).Error)
					want := tc.want
					if failed {
						want = 0
					}
					assert.Equal(t, beforeB+want, b.Quota)
					assert.Equal(t, 7, b.AffQuota, "rebate is immediately spendable, not pending")
					assert.Equal(t, 9+want, b.AffHistoryQuota)
					require.NoError(t, db.First(&c, c.Id).Error)
					expectedC := 40
					if !failed {
						expectedC += tc.amount
					}
					assert.Equal(t, expectedC, c.Quota)
					require.NoError(t, db.First(&code, code.Id).Error)
					status := common.RedemptionCodeStatusUsed
					if failed {
						status = common.RedemptionCodeStatusEnabled
					}
					assert.Equal(t, status, code.Status)
				})
			}
			unit := int(common.QuotaPerUnit)
			for i, tc := range []struct {
				name, provider, rate string
				amount               int64
				recharge             func(tradeNo string) error
				credited, want       int
				mode                 string
			}{
				{"epay top-up", PaymentProviderEpay, "5", 30, func(no string) error { _, err := RechargeEpay(no, "wxpay", ""); return err }, 30 * unit, 30 * unit / 20, ""},
				{"stripe top-up", PaymentProviderStripe, "5", 30, func(no string) error { return Recharge(no, "cus_1", "") }, 30 * unit, 30 * unit / 20, ""},
				{"creem top-up", PaymentProviderCreem, "5", 1000, func(no string) error { return RechargeCreem(no, "", "", "") }, 1000, 50, ""},
				{"waffo top-up", PaymentProviderWaffo, "5", 30, func(no string) error { return RechargeWaffo(no, "") }, 30 * unit, 30 * unit / 20, ""},
				{"waffo pancake top-up", PaymentProviderWaffoPancake, "5", 30, RechargeWaffoPancake, 30 * unit, 30 * unit / 20, ""},
				{"manually completed top-up", PaymentProviderEpay, "5", 30, func(no string) error { return ManualCompleteTopUp(no, "") }, 30 * unit, 30 * unit / 20, ""},
				{"top-up with rebates disabled", PaymentProviderEpay, "0", 30, func(no string) error { _, err := RechargeEpay(no, "", ""); return err }, 30 * unit, 0, ""},
				{"top-up without inviter", PaymentProviderEpay, "5", 30, func(no string) error { _, err := RechargeEpay(no, "", ""); return err }, 30 * unit, 0, "none"},
				// A paid order must complete even when the inviter cannot hold the rebate.
				{"top-up with full inviter wallet", PaymentProviderEpay, "5", 30, func(no string) error { _, err := RechargeEpay(no, "", ""); return err }, 30 * unit, 0, "full"},
			} {
				t.Run(tc.name, func(t *testing.T) {
					require.NoError(t, updateOptionMap("InviteRebatePercent", tc.rate))
					inviterQuota := 20
					if tc.mode == "full" {
						inviterQuota = common.MaxWalletQuota
					}
					inviter := User{Username: fmt.Sprintf("ti%d", i), AffCode: fmt.Sprintf("ti%d", i), Quota: inviterQuota}
					require.NoError(t, db.Create(&inviter).Error)
					payer := User{Username: fmt.Sprintf("tp%d", i), AffCode: fmt.Sprintf("tp%d", i), Quota: 40, InviterId: inviter.Id}
					if tc.mode == "none" {
						payer.InviterId = 0
					}
					require.NoError(t, db.Create(&payer).Error)
					order := TopUp{UserId: payer.Id, Amount: tc.amount, Money: float64(tc.amount), TradeNo: fmt.Sprintf("referral-%d", i), PaymentProvider: tc.provider, Status: common.TopUpStatusPending}
					require.NoError(t, db.Create(&order).Error)

					require.NoError(t, tc.recharge(order.TradeNo))
					// Providers retry callbacks; a repeat must never pay the inviter twice.
					_ = tc.recharge(order.TradeNo)

					require.NoError(t, db.First(&order, order.Id).Error)
					assert.Equal(t, common.TopUpStatusSuccess, order.Status)
					require.NoError(t, db.First(&payer, payer.Id).Error)
					assert.Equal(t, 40+tc.credited, payer.Quota)
					require.NotNil(t, order.BalanceAfter)
					assert.EqualValues(t, payer.Quota, *order.BalanceAfter)
					require.NoError(t, db.First(&inviter, inviter.Id).Error)
					assert.Equal(t, inviterQuota+tc.want, inviter.Quota)
					assert.Equal(t, tc.want, inviter.AffHistoryQuota)

					now := common.GetTimestamp()
					rebates, _, err := GetWalletLogs(inviter.Id, now-60, now+60, "rebate", 1, 20)
					require.NoError(t, err)
					if tc.want == 0 {
						assert.Empty(t, rebates)
					} else {
						assert.Len(t, rebates, 1, "the inviter sees one rebate in the wallet log")
					}
				})
			}
			t.Run("register counts invitations without fixed reward", func(t *testing.T) {
				old := common.QuotaForInviter
				common.QuotaForInviter = 500
				t.Cleanup(func() { common.QuotaForInviter = old })
				inviter := User{Username: "signup-inviter", AffCode: "signup-inviter", Quota: 20, AffQuota: 7, AffHistoryQuota: 9}
				require.NoError(t, db.Create(&inviter).Error)
				require.NoError(t, inviteUser(inviter.Id))
				require.NoError(t, db.First(&inviter, inviter.Id).Error)
				assert.Equal(t, 1, inviter.AffCount)
				assert.Equal(t, 20, inviter.Quota)
				assert.Equal(t, 7, inviter.AffQuota)
				assert.Equal(t, 9, inviter.AffHistoryQuota)
			})
		})
	}
}

func TestInviteRebatePercentValidation(t *testing.T) {
	for _, value := range []string{"-1", "100.01", "NaN", "+Inf", "1e999", "", "oops"} {
		assert.Error(t, validateOptionValue("InviteRebatePercent", value), value)
	}
	for _, value := range []string{"0", "10", "12.5", "100"} {
		assert.NoError(t, validateOptionValue("InviteRebatePercent", value), value)
	}
}
