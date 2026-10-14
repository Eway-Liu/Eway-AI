package controller

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupCockpitProfileTestDB(t *testing.T) *gorm.DB {
	t.Helper()
	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousType, previousLogType := common.MainDatabaseType(), common.LogDatabaseType()
	previousMaster, previousCache, previousRedis, previousSQLite := common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled, common.SQLitePath
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.SetDatabaseTypes(previousType, previousLogType)
		common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled, common.SQLitePath = previousMaster, previousCache, previousRedis, previousSQLite
	})
	t.Setenv("SQL_DSN", "")
	t.Setenv("LOG_SQL_DSN", "")
	common.IsMasterNode, common.MemoryCacheEnabled, common.RedisEnabled = false, false, false
	common.SQLitePath = filepath.Join(t.TempDir(), "cockpit.db")
	require.NoError(t, model.InitDB())
	db := model.DB
	sqlDB, err := db.DB()
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, sqlDB.Close()) })
	require.NoError(t, db.AutoMigrate(&model.Token{}, &model.User{}, &model.QuotaWarningState{}))
	require.NoError(t, db.Create(&model.User{Id: 1, Username: "owner", AffCode: "owner", Quota: 2500000}).Error)
	require.NoError(t, db.Create(&model.User{Id: 2, Username: "other", AffCode: "other", Quota: 99000000}).Error)
	previousUnit := common.QuotaPerUnit
	previousDisplay := *operation_setting.GetGeneralSetting()
	common.QuotaPerUnit = 500000
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	t.Cleanup(func() {
		common.QuotaPerUnit = previousUnit
		*operation_setting.GetGeneralSetting() = previousDisplay
	})
	return db
}

func TestGetCockpitToolsTokenProfileReturnsTokenUsage(t *testing.T) {
	db := setupCockpitProfileTestDB(t)
	token := &model.Token{
		UserId:         1,
		Key:            "cockpit-profile-key",
		Status:         common.TokenStatusEnabled,
		Name:           "cockpit",
		RemainQuota:    800000,
		UsedQuota:      200000,
		UnlimitedQuota: false,
		ExpiredTime:    123456,
	}
	require.NoError(t, db.Create(token).Error)

	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Set("token_id", token.Id)
	context.Set("id", 2) // The token owner, not another context user, owns the balance.
	GetCockpitToolsTokenProfile(context)

	require.Equal(t, http.StatusOK, recorder.Code)
	var response struct {
		Success bool `json:"success"`
		Data    struct {
			AccountBalance        float64 `json:"account_balance"`
			AccountBalanceDisplay string  `json:"account_balance_display"`
			PlanType              string  `json:"plan_type"`
			Usage                 struct {
				Summary        string  `json:"summary_display"`
				UsedPercent    float64 `json:"used_percent"`
				TotalGranted   int     `json:"total_granted"`
				TotalUsed      int     `json:"total_used"`
				TotalAvailable int     `json:"total_available"`
				Unlimited      bool    `json:"unlimited_quota"`
				ExpiresAt      int64   `json:"expires_at"`
			} `json:"usage"`
		} `json:"data"`
	}
	require.NoError(t, json.Unmarshal(recorder.Body.Bytes(), &response))
	require.True(t, response.Success)
	require.Equal(t, "Cockpit Api", response.Data.PlanType)
	require.Equal(t, 5.0, response.Data.AccountBalance)
	require.Equal(t, "$5.00", response.Data.AccountBalanceDisplay)
	require.Equal(t, "API 剩余 $1.60 / 限额 $2.00", response.Data.Usage.Summary)
	require.Equal(t, 20.0, response.Data.Usage.UsedPercent)
	require.Equal(t, 1000000, response.Data.Usage.TotalGranted)
	require.Equal(t, 200000, response.Data.Usage.TotalUsed)
	require.Equal(t, 800000, response.Data.Usage.TotalAvailable)
	require.False(t, response.Data.Usage.Unlimited)
	require.Equal(t, int64(123456), response.Data.Usage.ExpiresAt)
	require.NotContains(t, recorder.Body.String(), token.Key)
}

func TestGetCockpitToolsTokenProfileUnlimitedAndNoExpiry(t *testing.T) {
	db := setupCockpitProfileTestDB(t)
	token := &model.Token{UserId: 1, Key: "profileunlimited", UnlimitedQuota: true, ExpiredTime: -1}
	require.NoError(t, db.Create(token).Error)
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Set("token_id", token.Id)
	GetCockpitToolsTokenProfile(context)
	require.Equal(t, http.StatusOK, recorder.Code)
	var response map[string]interface{}
	require.NoError(t, json.Unmarshal(recorder.Body.Bytes(), &response))
	usage := response["data"].(map[string]interface{})["usage"].(map[string]interface{})
	require.Equal(t, true, usage["unlimited_quota"])
	require.Equal(t, "API 不限量", usage["summary_display"])
	require.Equal(t, float64(0), usage["expires_at"])
}

func TestGetCockpitToolsTokenProfileMissingOwner(t *testing.T) {
	db := setupCockpitProfileTestDB(t)
	token := &model.Token{UserId: 999, Key: "orphan-token"}
	require.NoError(t, db.Create(token).Error)
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Set("token_id", token.Id)
	GetCockpitToolsTokenProfile(context)
	require.Equal(t, http.StatusInternalServerError, recorder.Code)
	require.NotContains(t, recorder.Body.String(), "account_balance_display")
}

func TestGetCockpitToolsTokenProfileCurrencyDisplay(t *testing.T) {
	setupCockpitProfileTestDB(t)
	previousRate := operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 7
	t.Cleanup(func() { operation_setting.USDExchangeRate = previousRate })
	for _, test := range []struct {
		kind  string
		quota int
		want  string
	}{
		{"USD", 500000, "$1.00"},
		{"USD", 0, "$0.00"},
		{"USD", -500000, "$-1.00"},
		{"CNY", 500000, "¥7.00"},
		{"CUSTOM", 500000, "€2.00"},
		{"TOKENS", 500000, "500000 tokens"},
	} {
		settings := operation_setting.GetGeneralSetting()
		settings.QuotaDisplayType = test.kind
		settings.CustomCurrencySymbol = "€"
		settings.CustomCurrencyExchangeRate = 2
		require.Equal(t, test.want, cockpitQuotaDisplay(test.quota))
	}
}

func TestCockpitToolsTokenProfileRejectsUnauthorizedRequests(t *testing.T) {
	db := setupCockpitProfileTestDB(t)
	token := &model.Token{UserId: 1, Key: "profiledisabled", Status: common.TokenStatusDisabled}
	require.NoError(t, db.Create(token).Error)
	router := gin.New()
	router.GET("/api/cockpit-tools/token-profile", middleware.TokenAuthReadOnly(), GetCockpitToolsTokenProfile)
	for _, auth := range []string{"", "Bearer sk-profilemissing", "Bearer sk-profiledisabled"} {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodGet, "/api/cockpit-tools/token-profile", nil)
		request.Header.Set("Authorization", auth)
		router.ServeHTTP(recorder, request)
		require.Equal(t, http.StatusUnauthorized, recorder.Code)
		require.NotContains(t, recorder.Body.String(), "total_available")
	}
}
