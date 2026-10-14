package model

import (
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

// Removing the durable claim, relaxing the recovery boundary, or using stale
// database quota in batch mode must break these notification-cycle tests.
func TestQuotaWarningCycle(t *testing.T) {
	for _, engine := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(engine, func(t *testing.T) {
			var dialector gorm.Dialector
			switch engine {
			case "sqlite":
				dialector = sqlite.Open(t.TempDir() + "/quota-warning.db")
			case "mysql":
				dsn := os.Getenv("TEST_MYSQL_DSN")
				if dsn == "" {
					t.Skip("TEST_MYSQL_DSN is not configured")
				}
				dialector = mysql.Open(dsn)
			case "postgres":
				dsn := os.Getenv("TEST_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("TEST_POSTGRES_DSN is not configured")
				}
				dialector = postgres.New(postgres.Config{DSN: dsn, PreferSimpleProtocol: true})
			}
			config := &gorm.Config{NamingStrategy: schema.NamingStrategy{TablePrefix: fmt.Sprintf("qw_%d_", time.Now().UnixNano())}}
			db, err := gorm.Open(dialector, config)
			require.NoError(t, err)
			sqlDB, err := db.DB()
			require.NoError(t, err)
			if engine == "sqlite" {
				sqlDB.SetMaxOpenConns(1)
			}
			oldDB, oldLogDB, oldRedis, oldBatch, oldThreshold := DB, LOG_DB, common.RedisEnabled, common.BatchUpdateEnabled, common.QuotaRemindThreshold
			oldMainType, oldLogType := common.MainDatabaseType(), common.LogDatabaseType()
			typeByEngine := map[string]common.DatabaseType{"sqlite": common.DatabaseTypeSQLite, "mysql": common.DatabaseTypeMySQL, "postgres": common.DatabaseTypePostgreSQL}
			common.SetDatabaseTypes(typeByEngine[engine], typeByEngine[engine])
			initCol()
			DB, LOG_DB, common.RedisEnabled, common.BatchUpdateEnabled, common.QuotaRemindThreshold = db, db, false, false, 100
			t.Cleanup(func() {
				require.NoError(t, db.Migrator().DropTable(&QuotaWarningState{}, &Redemption{}, &Log{}, &User{}))
				require.NoError(t, sqlDB.Close())
				DB, LOG_DB, common.RedisEnabled, common.BatchUpdateEnabled, common.QuotaRemindThreshold = oldDB, oldLogDB, oldRedis, oldBatch, oldThreshold
				common.SetDatabaseTypes(oldMainType, oldLogType)
				initCol()
			})
			// Upgrade an existing user database; creating the new table twice
			// must leave the user's balance and the saved claim intact.
			require.NoError(t, db.AutoMigrate(&User{}, &Redemption{}, &Log{}))
			user := createReserveTestUser(t, 101)
			require.NoError(t, db.AutoMigrate(&QuotaWarningState{}))
			claim, err := ClaimQuotaWarning(user.Id, 101, 100)
			require.NoError(t, err)
			assert.Empty(t, claim)
			require.NoError(t, db.Model(&user).Update("quota", 100).Error)
			claim, err = ClaimQuotaWarning(user.Id, 100, 100)
			require.NoError(t, err)
			assert.Empty(t, claim, "exactly at the threshold must not notify")
			require.NoError(t, db.Model(&user).Update("quota", 99).Error)
			first, err := ClaimQuotaWarning(user.Id, 99, 100)
			require.NoError(t, err)
			require.NotEmpty(t, first)
			claim, err = ClaimQuotaWarning(user.Id, 98, 100)
			require.NoError(t, err)
			assert.Empty(t, claim, "remaining below the threshold must not notify twice")
			require.NoError(t, db.AutoMigrate(&QuotaWarningState{}))
			require.NoError(t, db.AutoMigrate(&QuotaWarningState{}))
			reopened, err := gorm.Open(dialector, config)
			require.NoError(t, err)
			DB = reopened
			claim, err = ClaimQuotaWarning(user.Id, 99, 100)
			require.NoError(t, err)
			assert.Empty(t, claim, "a new database connection must preserve suppression")
			DB = db
			reopenedSQL, err := reopened.DB()
			require.NoError(t, err)
			require.NoError(t, reopenedSQL.Close())
			assert.Equal(t, 99, getUserQuotaFromDB(t, user.Id))

			// A failed send is retryable. A delayed failure from an old cycle
			// must never release the claim for a later notification cycle.
			require.NoError(t, ReleaseQuotaWarning(user.Id, first))
			first, err = ClaimQuotaWarning(user.Id, 99, 100)
			require.NoError(t, err)
			require.NotEmpty(t, first)
			require.NoError(t, IncreaseUserQuota(user.Id, 1, true))
			claim, err = ClaimQuotaWarning(user.Id, 99, 100)
			require.NoError(t, err)
			assert.Empty(t, claim, "crediting to exactly the threshold must not rearm")
			require.NoError(t, IncreaseUserQuota(user.Id, 1, true))
			claim, err = ClaimQuotaWarning(user.Id, 99, 100)
			require.NoError(t, err)
			assert.Empty(t, claim, "an old settlement below threshold must not notify after recovery")
			require.NoError(t, db.Model(&user).Update("quota", 99).Error)
			second, err := ClaimQuotaWarning(user.Id, 99, 100)
			require.NoError(t, err)
			require.NotEmpty(t, second)
			require.NoError(t, ReleaseQuotaWarning(user.Id, first))
			claim, err = ClaimQuotaWarning(user.Id, 99, 100)
			require.NoError(t, err)
			assert.Empty(t, claim, "a stale failed send must not delete the new claim")

			t.Run("concurrent_first_crossing", func(t *testing.T) {
				concurrentUser := createReserveTestUser(t, 99)
				start := make(chan struct{})
				claims, errs := make([]string, 8), make([]error, 8)
				var wg sync.WaitGroup
				for i := range claims {
					wg.Go(func() { <-start; claims[i], errs[i] = ClaimQuotaWarning(concurrentUser.Id, 99, 100) })
				}
				close(start)
				wg.Wait()
				count := 0
				for i := range claims {
					require.NoError(t, errs[i])
					if claims[i] != "" {
						count++
					}
				}
				assert.Equal(t, 1, count)
			})

			t.Run("personal_threshold_and_manual_credit", func(t *testing.T) {
				personal := createReserveTestUser(t, 19)
				personal.SetSetting(dto.UserSetting{QuotaWarningThreshold: 20})
				require.NoError(t, db.Model(&personal).Update("setting", personal.Setting).Error)
				claim, err := ClaimQuotaWarning(personal.Id, 19, 20)
				require.NoError(t, err)
				require.NotEmpty(t, claim)
				_, err = AdjustUserQuota(personal.Id, common.RoleRootUser, "add", 2)
				require.NoError(t, err)
				require.NoError(t, db.Model(&personal).Update("quota", 19).Error)
				claim, err = ClaimQuotaWarning(personal.Id, 19, 20)
				require.NoError(t, err)
				assert.NotEmpty(t, claim, "the personal threshold must also control recovery")
			})

			t.Run("redis_batch_and_redemption_credit", func(t *testing.T) {
				useUserCacheMiniRedis(t)
				resetBatchUpdateTestState(t)
				common.BatchUpdateEnabled = true
				wallet := createReserveTestUser(t, 200)
				reserved, err := TryReserveUserQuota(wallet.Id, 102)
				require.NoError(t, err)
				require.True(t, reserved)
				claim, err := ClaimQuotaWarning(wallet.Id, 98, 100)
				require.NoError(t, err)
				require.NotEmpty(t, claim)
				for _, step := range []struct {
					credit, consume int
					want            bool
				}{{1, 0, false}, {1, 1, false}, {2, 2, true}} {
					card := Redemption{UserId: 1, Key: common.GetRandomString(32), Status: common.RedemptionCodeStatusEnabled, Name: "quota-warning-card", Quota: step.credit}
					require.NoError(t, db.Create(&card).Error)
					credited, err := Redeem(card.Key, wallet.Id)
					require.NoError(t, err)
					assert.Equal(t, step.credit, credited)
					if step.consume > 0 {
						reserved, err = TryReserveUserQuota(wallet.Id, step.consume)
						require.NoError(t, err)
						require.True(t, reserved)
					}
					claim, err = ClaimQuotaWarning(wallet.Id, 98, 100)
					require.NoError(t, err)
					assert.Equal(t, step.want, claim != "")
				}
			})
		})
	}
}
