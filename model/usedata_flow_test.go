package model

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"testing/synctest"
	"time"

	"github.com/glebarez/sqlite"
	"gorm.io/driver/mysql"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"

	"github.com/QuantumNous/new-api/common"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type quotaDataBeforeCacheTokens struct {
	Id        int    `gorm:"column:id;primaryKey"`
	UserID    int    `gorm:"column:user_id"`
	Username  string `gorm:"column:username"`
	ModelName string `gorm:"column:model_name"`
	CreatedAt int64  `gorm:"column:created_at"`
	UseGroup  string `gorm:"column:use_group"`
	TokenID   int    `gorm:"column:token_id"`
	ChannelID int    `gorm:"column:channel_id"`
	NodeName  string `gorm:"column:node_name"`
	TokenUsed int    `gorm:"column:token_used"`
	Count     int    `gorm:"column:count"`
	Quota     int    `gorm:"column:quota"`
}

func (quotaDataBeforeCacheTokens) TableName() string {
	return "quota_data_upgrade_test"
}

func seedFlowQuotaData(t *testing.T, quotaData QuotaData) {
	t.Helper()
	require.NoError(t, DB.Create(&quotaData).Error)
}

func seedFlowConsumeLogs(t *testing.T, q QuotaData) {
	t.Helper()
	other := NewLogOther()
	other.SetAdmin("node_name", q.NodeName)
	for i := range q.Count {
		quota, tokens := q.Quota/q.Count, q.TokenUsed/q.Count
		if i == 0 {
			quota += q.Quota % q.Count
			tokens += q.TokenUsed % q.Count
		}
		require.NoError(t, LOG_DB.Create(&Log{UserId: q.UserID, Username: q.Username, ModelName: q.ModelName, CreatedAt: q.CreatedAt, Type: LogTypeConsume, Quota: quota, PromptTokens: tokens, Group: q.UseGroup, TokenId: q.TokenID, ChannelId: q.ChannelID, Other: other.JSONString()}).Error)
	}
}

func TestUsageStatisticsReadsDurableLogsBeforeCacheFlush(t *testing.T) {
	truncateTables(t)
	// A stale hourly summary must not replace or duplicate retained detail.
	seedFlowQuotaData(t, QuotaData{UserID: 1, Username: "alice", ModelName: "gpt-a", CreatedAt: 3600, Count: 99, Quota: 999})
	seedFlowQuotaData(t, QuotaData{UserID: 1, Username: "alice", ModelName: "archive", CreatedAt: 0, Count: 2, Quota: 7})
	for _, timestamp := range []int64{3660, 3700, 3799, 3800} {
		log := Log{UserId: 1, Username: "alice", ModelName: "gpt-a", CreatedAt: timestamp, Type: LogTypeConsume, Quota: 10, PromptTokens: 5, CompletionTokens: 3, Group: "vip"}
		if timestamp == 3700 {
			other := NewLogOther()
			other.SetPublic("cache_tokens", 900)
			other.SetPublic("cache_write_tokens", 250)
			log.Other = other.JSONString()
		}
		require.NoError(t, DB.Create(&log).Error)
	}
	rows, err := GetAllQuotaDates(3700, 3800, "")
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, 2, rows[0].Count)
	require.Equal(t, 20, rows[0].Quota)
	require.Equal(t, 10, rows[0].PromptTokens)
	require.Equal(t, 6, rows[0].CompletionTokens)
	require.Equal(t, 16, rows[0].TokenUsed)
	require.EqualValues(t, 900, rows[0].CacheReadTokens)
	require.EqualValues(t, 250, rows[0].CacheCreationTokens)
	flow, err := GetFlowQuotaData(3700, 3800, "", 1, common.RoleCommonUser)
	require.NoError(t, err)
	require.Len(t, flow, 1)
	require.Equal(t, 20, flow[0].Quota)
	rankings, err := GetRankingQuotaTotals(3700, 3800)
	require.NoError(t, err)
	require.Len(t, rankings, 1)
	require.Equal(t, int64(16), rankings[0].TotalTokens)
	rows, err = GetAllQuotaDates(0, 3800, "")
	require.NoError(t, err)
	var total int
	for _, row := range rows {
		total += row.Quota
	}
	require.Equal(t, 30, total, "never mix archives into retained log statistics")
}

func TestUsageRangesIncludeStartAndExcludeEnd(t *testing.T) {
	truncateTables(t)
	for _, timestamp := range []int64{3599, 3600, 7199, 7200} {
		seedFlowQuotaData(t, QuotaData{UserID: 1, Username: "alice", ModelName: "gpt-a", UseGroup: "vip", CreatedAt: timestamp, Quota: 10, Count: 1, TokenUsed: 5})
		require.NoError(t, DB.Create(&Log{UserId: 1, Username: "alice", ModelName: "gpt-a", CreatedAt: timestamp, Type: LogTypeConsume, Quota: 10, PromptTokens: 5, Group: "vip"}).Error)
	}
	rows, err := GetAllQuotaDates(3600, 7200, "")
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, 2, rows[0].Count)
	flow, err := GetFlowQuotaData(3600, 7200, "", 1, common.RoleCommonUser)
	require.NoError(t, err)
	require.Len(t, flow, 1)
	require.Equal(t, 20, flow[0].Quota)
	rankings, err := GetRankingQuotaTotals(3600, 7200)
	require.NoError(t, err)
	require.Len(t, rankings, 1)
	require.Equal(t, int64(10), rankings[0].TotalTokens)
	_, total, err := GetAllLogs(LogFilter{Type: LogTypeConsume, StartTimestamp: 3600, EndTimestamp: 7200}, 0, 20)
	require.NoError(t, err)
	require.Equal(t, int64(2), total)
	stat, err := SumUsedQuota(LogTypeConsume, 3600, 7200, "", "", "", 0, "")
	require.NoError(t, err)
	require.Equal(t, 20, stat.Quota)
}

func seedFlowLookupData(t *testing.T) {
	t.Helper()
	require.NoError(t, DB.Create(&Channel{Id: 1, Name: "east"}).Error)
	require.NoError(t, DB.Create(&Channel{Id: 2, Name: "west"}).Error)
	require.NoError(t, DB.Create(&Token{Id: 11, UserId: 1, Key: "sk-primary", Name: "primary"}).Error)
	require.NoError(t, DB.Create(&Token{Id: 22, UserId: 2, Key: "sk-backup", Name: "backup"}).Error)
	require.NoError(t, DB.Delete(&Token{Id: 11}).Error)
}

func TestGetFlowQuotaDataUsesQuotaDataRoleSpecificDimensions(t *testing.T) {
	truncateTables(t)
	seedFlowLookupData(t)

	seedFlowConsumeLogs(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		NodeName:  "node-a",
		TokenID:   11,
		UseGroup:  "vip",
		ModelName: "gpt-a",
		ChannelID: 1,
		CreatedAt: 1000,
		Count:     2,
		Quota:     100,
		TokenUsed: 40,
	})
	seedFlowConsumeLogs(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		NodeName:  "node-a",
		TokenID:   11,
		UseGroup:  "vip",
		ModelName: "gpt-a",
		ChannelID: 1,
		CreatedAt: 1100,
		Count:     1,
		Quota:     50,
		TokenUsed: 20,
	})
	seedFlowConsumeLogs(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		NodeName:  "node-a",
		TokenID:   11,
		UseGroup:  "vip",
		ModelName: "gpt-a",
		ChannelID: 2,
		CreatedAt: 1200,
		Count:     1,
		Quota:     25,
		TokenUsed: 10,
	})
	seedFlowConsumeLogs(t, QuotaData{
		UserID:    2,
		Username:  "bob",
		NodeName:  "node-b",
		TokenID:   22,
		UseGroup:  "default",
		ModelName: "gpt-b",
		ChannelID: 1,
		CreatedAt: 1300,
		Count:     3,
		Quota:     70,
		TokenUsed: 30,
	})
	seedFlowConsumeLogs(t, QuotaData{
		UserID:    1,
		Username:  "alice",
		ModelName: "legacy",
		CreatedAt: 1400,
		Count:     99,
		Quota:     999,
		TokenUsed: 999,
	})

	rootRows, err := GetFlowQuotaData(900, 2000, "", 0, common.RoleRootUser)
	require.NoError(t, err)
	require.Len(t, rootRows, 3)
	// Token 11 was soft-deleted, so its name is intentionally left empty for the
	// frontend to render a localized "deleted (id)" label instead.
	require.Equal(t, FlowQuotaData{
		UserID:      1,
		Username:    "alice",
		NodeName:    "node-a",
		TokenID:     11,
		TokenName:   "",
		UseGroup:    "vip",
		ChannelID:   1,
		ChannelName: "east",
		ModelName:   "gpt-a",
		TokenUsed:   60,
		Count:       3,
		Quota:       150,
	}, *rootRows[0])
	// A token that still exists resolves to its current name.
	require.Equal(t, 22, rootRows[1].TokenID)
	require.Equal(t, "backup", rootRows[1].TokenName)

	adminRows, err := GetFlowQuotaData(900, 2000, "alice", 0, common.RoleAdminUser)
	require.NoError(t, err)
	require.Len(t, adminRows, 2)
	require.Equal(t, 0, adminRows[0].TokenID)
	require.Empty(t, adminRows[0].TokenName)
	require.Empty(t, adminRows[0].NodeName)
	require.Equal(t, "alice", adminRows[0].Username)
	require.Equal(t, "vip", adminRows[0].UseGroup)
	require.Equal(t, "east", adminRows[0].ChannelName)
	require.Equal(t, 150, adminRows[0].Quota)

	selfRows, err := GetFlowQuotaData(900, 2000, "", 1, common.RoleCommonUser)
	require.NoError(t, err)
	require.Len(t, selfRows, 1)
	require.Empty(t, selfRows[0].Username)
	require.Equal(t, 0, selfRows[0].ChannelID)
	require.Empty(t, selfRows[0].ChannelName)
	require.Empty(t, selfRows[0].TokenName)
	require.Equal(t, "vip", selfRows[0].UseGroup)
	require.Equal(t, 175, selfRows[0].Quota)
}

func TestLogQuotaDataSplitsRowsByUseGroupTokenChannelAndNode(t *testing.T) {
	truncateTables(t)
	CacheQuotaDataLock.Lock()
	CacheQuotaData = make(map[string]*QuotaData)
	CacheQuotaDataLock.Unlock()

	LogQuotaData(QuotaDataLogParams{
		UserID:    1,
		Username:  "alice",
		ModelName: "gpt-a",
		CreatedAt: 3661,
		UseGroup:  "vip",
		TokenID:   11,
		ChannelID: 1,
		NodeName:  "node-a",
		Quota:     100,
		TokenUsed: 40,
	})
	LogQuotaData(QuotaDataLogParams{
		UserID:    1,
		Username:  "alice",
		ModelName: "gpt-a",
		CreatedAt: 3700,
		UseGroup:  "vip",
		TokenID:   11,
		ChannelID: 1,
		NodeName:  "node-a",
		Quota:     50,
		TokenUsed: 20,
	})
	LogQuotaData(QuotaDataLogParams{
		UserID:    1,
		Username:  "alice",
		ModelName: "gpt-a",
		CreatedAt: 3700,
		UseGroup:  "default",
		TokenID:   11,
		ChannelID: 1,
		NodeName:  "node-a",
		Quota:     25,
		TokenUsed: 10,
	})

	saveQuotaDataCache(t.Context())

	var rows []QuotaData
	require.NoError(t, DB.Order("quota DESC").Find(&rows).Error)
	require.Len(t, rows, 2)
	require.Equal(t, int64(3600), rows[0].CreatedAt)
	require.Equal(t, "vip", rows[0].UseGroup)
	require.Equal(t, 11, rows[0].TokenID)
	require.Equal(t, 1, rows[0].ChannelID)
	require.Equal(t, "node-a", rows[0].NodeName)
	require.Equal(t, 2, rows[0].Count)
	require.Equal(t, 150, rows[0].Quota)
	require.Equal(t, 60, rows[0].TokenUsed)
	require.Equal(t, "default", rows[1].UseGroup)
	require.Equal(t, 25, rows[1].Quota)
}

func TestSaveQuotaDataCacheRetainsFailedRowAndRetries(t *testing.T) {
	truncateTables(t)
	CacheQuotaDataLock.Lock()
	CacheQuotaData = make(map[string]*QuotaData)
	CacheQuotaDataLock.Unlock()
	t.Cleanup(func() {
		CacheQuotaDataLock.Lock()
		CacheQuotaData = make(map[string]*QuotaData)
		CacheQuotaDataLock.Unlock()
	})
	previousExport := common.DataExportEnabled
	common.DataExportEnabled = true
	t.Cleanup(func() { common.DataExportEnabled = previousExport })
	for _, modelName := range []string{"gpt-a", "gpt-b"} {
		seedFlowQuotaData(t, QuotaData{UserID: 1, Username: "alice", ModelName: modelName, CreatedAt: 3600, Quota: 10, Count: 1})
		LogQuotaData(QuotaDataLogParams{UserID: 1, Username: "alice", ModelName: modelName, CreatedAt: 3700, Quota: 25, TokenUsed: 5})
	}
	const callback = "test:fail_quota_flush"
	writes := 0
	require.NoError(t, DB.Callback().Update().Before("gorm:update").Register(callback, func(tx *gorm.DB) {
		writes++
		if writes == 2 {
			tx.AddError(errors.New("injected write failure"))
		}
	}))
	t.Cleanup(func() { DB.Callback().Update().Remove(callback) })
	saveQuotaDataCache(t.Context())
	require.Len(t, CacheQuotaData, 1, "only the failed row waits for the next save")
	var total int
	require.NoError(t, DB.Model(&QuotaData{}).Select("sum(quota)").Scan(&total).Error)
	require.Equal(t, 45, total)
	var row QuotaData
	require.NoError(t, DB.Callback().Update().Remove(callback))
	saveQuotaDataCache(t.Context())
	require.Empty(t, CacheQuotaData)
	require.NoError(t, DB.First(&row).Error)
	require.Equal(t, 35, row.Quota)
	require.Equal(t, 2, row.Count)
	require.Equal(t, 5, row.TokenUsed)
	require.NoError(t, DB.Model(&QuotaData{}).Select("sum(quota)").Scan(&total).Error)
	require.Equal(t, 70, total)
	saveQuotaDataCache(t.Context())
	require.NoError(t, DB.First(&row).Error)
	require.Equal(t, 35, row.Quota)
}

func TestUsageStatisticsDatabaseMatrix(t *testing.T) {
	for _, engine := range []string{"sqlite", "mysql", "postgres"} {
		t.Run(engine, func(t *testing.T) {
			var driver gorm.Dialector
			dbType := common.DatabaseTypeSQLite
			switch engine {
			case "sqlite":
				driver = sqlite.Open(filepath.Join(t.TempDir(), "usage.db"))
			case "mysql":
				dsn := os.Getenv("TEST_MYSQL_DSN")
				if dsn == "" {
					t.Skip("TEST_MYSQL_DSN not configured")
				}
				driver, dbType = mysql.Open(dsn), common.DatabaseTypeMySQL
			case "postgres":
				dsn := os.Getenv("TEST_POSTGRES_DSN")
				if dsn == "" {
					t.Skip("TEST_POSTGRES_DSN not configured")
				}
				driver, dbType = postgres.Open(dsn), common.DatabaseTypePostgreSQL
			}
			db, err := gorm.Open(driver, &gorm.Config{Logger: logger.Default.LogMode(logger.Silent)})
			require.NoError(t, err)
			conn, err := db.DB()
			require.NoError(t, err)
			oldDB, oldLogDB := DB, LOG_DB
			oldMainType, oldLogType := common.MainDatabaseType(), common.LogDatabaseType()
			DB, LOG_DB = db, db
			common.SetDatabaseTypes(dbType, dbType)
			initCol()
			t.Cleanup(func() {
				DB, LOG_DB = oldDB, oldLogDB
				common.SetDatabaseTypes(oldMainType, oldLogType)
				initCol()
				conn.Close()
			})
			legacy := quotaDataBeforeCacheTokens{
				Id: 17, UserID: 23, Username: "upgrade-user", ModelName: "upgrade-model",
				CreatedAt: 3600, UseGroup: "vip", TokenID: 5, ChannelID: 7,
				NodeName: "node-a", TokenUsed: 11, Count: 2, Quota: 31,
			}
			require.NoError(t, db.AutoMigrate(&legacy))
			require.NoError(t, db.Create(&legacy).Error)
			t.Cleanup(func() { require.NoError(t, db.Migrator().DropTable(&legacy)) })
			for range 2 {
				require.NoError(t, db.Table(legacy.TableName()).AutoMigrate(&QuotaData{}))
			}
			var upgraded QuotaData
			require.NoError(t, db.Table(legacy.TableName()).First(&upgraded, legacy.Id).Error)
			require.Equal(t, legacy.UserID, upgraded.UserID)
			require.Equal(t, legacy.Username, upgraded.Username)
			require.Equal(t, legacy.ModelName, upgraded.ModelName)
			require.Equal(t, legacy.CreatedAt, upgraded.CreatedAt)
			require.Equal(t, legacy.TokenUsed, upgraded.TokenUsed)
			require.Equal(t, legacy.Count, upgraded.Count)
			require.Equal(t, legacy.Quota, upgraded.Quota)
			require.Zero(t, upgraded.CacheReadTokens)
			require.Zero(t, upgraded.CacheCreationTokens)
			require.NoError(t, db.Migrator().DropTable(&legacy))
			require.NoError(t, db.AutoMigrate(&Log{}, &QuotaData{}, &Token{}, &Channel{}))
			var version string
			if engine == "sqlite" {
				require.NoError(t, db.Raw("select sqlite_version()").Scan(&version).Error)
			} else {
				require.NoError(t, db.Raw("select version()").Scan(&version).Error)
			}
			t.Logf("%s: %s", engine, version)
			t.Run("exact-boundaries", TestUsageRangesIncludeStartAndExcludeEnd)
			t.Run("durable-source", TestUsageStatisticsReadsDurableLogsBeforeCacheFlush)
			t.Run("role-isolation", TestGetFlowQuotaDataUsesQuotaDataRoleSpecificDimensions)
			t.Run("failed-row-retry", TestSaveQuotaDataCacheRetainsFailedRowAndRetries)
		})
	}
}

func TestUsageStatisticsSeparateLogDatabaseAndQueryFailure(t *testing.T) {
	logDB, err := gorm.Open(sqlite.Open(filepath.Join(t.TempDir(), "separate-logs.db")), &gorm.Config{})
	require.NoError(t, err)
	require.NoError(t, logDB.AutoMigrate(&Log{}))
	previous := LOG_DB
	LOG_DB = logDB
	t.Cleanup(func() { LOG_DB = previous; conn, _ := logDB.DB(); conn.Close() })
	require.NoError(t, logDB.Create(&Log{UserId: 1, Username: "alice", Type: LogTypeConsume, CreatedAt: 3700, Quota: 17, Group: "vip"}).Error)
	rows, err := GetQuotaDataByUserId(1, 3700, 3800)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, 17, rows[0].Quota)
	_, err = GetQuotaDataByUserId(0, 3700, 3800)
	require.Error(t, err)
	_, err = GetFlowQuotaData(3700, 3800, "", 0, common.RoleCommonUser)
	require.Error(t, err)
	require.NoError(t, logDB.Migrator().DropTable(&Log{}))
	_, err = GetQuotaDataByUserId(1, 3700, 3800)
	require.Error(t, err)
	_, err = GetRankingQuotaTotals(3700, 3800)
	require.Error(t, err)
}
func TestDashboardShutdownDuringPeriodicSave(t *testing.T) {
	truncateTables(t)
	enabled, interval := common.DataExportEnabled, common.DataExportInterval
	common.DataExportEnabled, common.DataExportInterval = true, 1
	t.Cleanup(func() {
		common.DataExportEnabled, common.DataExportInterval = enabled, interval
	})
	db, err := DB.DB()
	require.NoError(t, err)

	for _, recoverDB := range []bool{false, true} {
		synctest.Test(t, func(t *testing.T) {
			// Occupy the fixture's only connection before the first save.
			conn, err := db.Conn(t.Context())
			require.NoError(t, err)
			params := QuotaDataLogParams{UserID: 1, ModelName: "test", CreatedAt: 3661, Quota: 100}
			LogQuotaData(params)
			stop := StartQuotaDataUpdater()
			synctest.Wait()
			ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
			defer cancel()
			if !recoverDB {
				require.ErrorIs(t, stop(ctx), context.DeadlineExceeded)
				synctest.Wait()
				require.NoError(t, conn.Close())
				return
			}
			// A request finishing during the write belongs to the final save.
			params.Quota = 50
			LogQuotaData(params)
			require.NoError(t, conn.Close())
			require.NoError(t, stop(ctx))
		})
		var rows []QuotaData
		require.NoError(t, DB.Find(&rows).Error)
		if recoverDB {
			require.Len(t, rows, 1)
			// The save that failed in the first round kept its 100.
			assert.Equal(t, 3, rows[0].Count)
			assert.Equal(t, 250, rows[0].Quota)
		} else {
			assert.Empty(t, rows)
		}
	}
}
