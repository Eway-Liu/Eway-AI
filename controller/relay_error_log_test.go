package controller

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/ratio_setting"

	"github.com/gin-gonic/gin"
	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func TestProcessChannelErrorUsesSnapshotWithoutLeakingChannelMetadata(t *testing.T) {
	gin.SetMode(gin.TestMode)
	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousRedisEnabled := common.RedisEnabled
	previousMainDatabaseType := common.MainDatabaseType()
	previousLogDatabaseType := common.LogDatabaseType()
	previousLogConsume := common.LogConsumeEnabled

	database, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := database.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, database.AutoMigrate(&model.User{}, &model.QuotaWarningState{}, &model.Log{}))
	model.DB, model.LOG_DB = database, database
	common.RedisEnabled = false
	common.SetDatabaseTypes(common.DatabaseTypeSQLite, common.DatabaseTypeSQLite)
	common.LogConsumeEnabled = true
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.RedisEnabled = previousRedisEnabled
		common.SetDatabaseTypes(previousMainDatabaseType, previousLogDatabaseType)
		common.LogConsumeEnabled = previousLogConsume
		require.NoError(t, sqlDB.Close())
	})

	require.NoError(t, database.Create(&model.User{Id: 7, Username: "log-owner", Group: "default"}).Error)
	recorder := httptest.NewRecorder()
	ctx, _ := gin.CreateTestContext(recorder)
	ctx.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
	ctx.Set("id", 7)
	ctx.Set("username", "log-owner")
	ctx.Set("token_name", "test-token")
	ctx.Set("token_id", 11)
	ctx.Set("original_model", "gpt-test")
	ctx.Set("group", "default")
	ctx.Set("channel_id", 202)
	ctx.Set("channel_name", "mutable-context-channel")
	ctx.Set("channel_type", 9)
	ctx.Set("use_channel", []string{"101"})
	common.SetContextKey(ctx, constant.ContextKeyRequestStartTime, time.Now().Add(-time.Second))

	channelSnapshot := types.ChannelError{
		ChannelId:   101,
		ChannelType: 1,
		ChannelName: "snapshot-channel",
		AutoBan:     false,
	}
	apiErr := types.NewOpenAIError(errors.New("upstream failed"), types.ErrorCodeBadResponseStatusCode, http.StatusBadGateway)

	// The failed attempt is kept for the request's one usage log row, which
	// the request writes when it ends.
	processChannelError(ctx, channelSnapshot, apiErr, nil)
	var count int64
	require.NoError(t, database.Model(&model.Log{}).Count(&count).Error)
	assert.Zero(t, count)
	service.RecordRelayErrorLog(ctx, channelSnapshot.ChannelId, apiErr, nil)

	var stored model.Log
	require.NoError(t, database.First(&stored).Error)
	assert.Equal(t, model.LogTypeConsume, stored.Type)
	assert.Zero(t, stored.Quota)
	assert.Equal(t, channelSnapshot.ChannelId, stored.ChannelId)
	storedOther, err := common.StrToMap(stored.Other)
	require.NoError(t, err)
	outcome := storedOther["outcome"].(map[string]any)
	assert.Equal(t, "failure", outcome["status"])
	assert.Equal(t, "request_error", outcome["reason"])
	assert.Equal(t, string(types.ErrorCodeBadResponseStatusCode), outcome["error_code"])
	assert.Equal(t, float64(http.StatusBadGateway), outcome["status_code"])
	for _, key := range []string{"channel_id", "channel_name", "channel_type"} {
		assert.NotContains(t, storedOther, key)
	}
	adminInfo, ok := storedOther["admin_info"].(map[string]any)
	require.True(t, ok)
	assert.Equal(t, []any{"101"}, adminInfo["use_channel"])
	attempts := adminInfo["attempt_errors"].([]any)
	require.Len(t, attempts, 1)
	assert.Equal(t, float64(channelSnapshot.ChannelId), attempts[0].(map[string]any)["channel_id"])

	// A second failure path of the same request writes no second row.
	service.RecordRelayErrorLog(ctx, channelSnapshot.ChannelId, apiErr, nil)
	logs, total, err := model.GetUserLogs(7, model.LogFilter{Type: model.LogTypeConsume}, 0, 10)
	require.NoError(t, err)
	require.Equal(t, int64(1), total)
	require.Len(t, logs, 1)
	assert.Equal(t, channelSnapshot.ChannelId, logs[0].ChannelId)
	assert.Empty(t, logs[0].ChannelName)
	userOther, err := common.StrToMap(logs[0].Other)
	require.NoError(t, err)
	assert.NotContains(t, userOther, "admin_info")
	for _, key := range []string{"channel_id", "channel_name", "channel_type"} {
		assert.NotContains(t, userOther, key)
	}
}

// A channel test the upstream rejects writes a failed usage log row under the
// Model test token.
func TestFailedChannelTestRecordsErrorLog(t *testing.T) {
	gin.SetMode(gin.TestMode)
	previousDB, previousLogDB := model.DB, model.LOG_DB
	previousRedisEnabled := common.RedisEnabled
	previousMainDatabaseType, previousLogDatabaseType := common.MainDatabaseType(), common.LogDatabaseType()
	previousLogConsume := common.LogConsumeEnabled

	database, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := database.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	require.NoError(t, database.AutoMigrate(&model.User{}, &model.Log{}, &model.Channel{}, &model.Ability{}))
	model.DB, model.LOG_DB = database, database
	common.RedisEnabled = false
	common.SetDatabaseTypes(common.DatabaseTypeSQLite, common.DatabaseTypeSQLite)
	common.LogConsumeEnabled = true
	t.Cleanup(func() {
		model.DB, model.LOG_DB = previousDB, previousLogDB
		common.RedisEnabled = previousRedisEnabled
		common.SetDatabaseTypes(previousMainDatabaseType, previousLogDatabaseType)
		common.LogConsumeEnabled = previousLogConsume
		require.NoError(t, sqlDB.Close())
	})

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte(`{"error":{"message":"No available accounts","type":"api_error"}}`))
	}))
	t.Cleanup(upstream.Close)

	require.NoError(t, database.Create(&model.User{Id: 1, Username: "root", Group: "default", Role: common.RoleRootUser, Status: common.UserStatusEnabled}).Error)
	baseURL := upstream.URL
	testModel := "gpt-test"
	originalPrices := ratio_setting.ModelPrice2JSONString()
	require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(`{"gpt-test":0.01}`))
	t.Cleanup(func() { require.NoError(t, ratio_setting.UpdateModelPriceByJSONString(originalPrices)) })
	channel := &model.Channel{Id: 13, Type: constant.ChannelTypeOpenAI, Name: "CC", Key: "sk-test", Status: common.ChannelStatusEnabled,
		BaseURL: &baseURL, Models: testModel, Group: "CC", TestModel: &testModel}
	require.NoError(t, database.Create(channel).Error)

	summary := testChannelForHealthCheck(context.Background(), channel, 1, false, int64(time.Minute/time.Millisecond))
	assert.Equal(t, 1, summary.Failed)

	var logs []model.Log
	require.NoError(t, database.Find(&logs).Error)
	require.Len(t, logs, 1)
	assert.Equal(t, model.LogTypeConsume, logs[0].Type)
	assert.Zero(t, logs[0].Quota)
	assert.Equal(t, "Model test", logs[0].TokenName)
	assert.Equal(t, channel.Id, logs[0].ChannelId)
	assert.Equal(t, testModel, logs[0].ModelName)
	assert.Contains(t, logs[0].Content, "No available accounts")
	other, err := common.StrToMap(logs[0].Other)
	require.NoError(t, err)
	outcome := other["outcome"].(map[string]any)
	assert.Equal(t, "failure", outcome["status"])
	assert.Equal(t, float64(http.StatusServiceUnavailable), outcome["status_code"])
}
