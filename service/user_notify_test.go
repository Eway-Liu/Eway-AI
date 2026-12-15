package service

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/system_setting"

	"github.com/glebarez/sqlite"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// Disabling either switch must leave the durable claim available for a later
// delivery. Replacing the claim with a threshold-crossing check loses retries.
func TestWalletReminderSwitchesPreserveDurableClaim(t *testing.T) {
	user := setupAuthSessionTestDB(t)
	previousEnabled, previousThreshold := common.QuotaRemindEnabled, common.QuotaRemindThreshold
	previousBatch, previousCache := common.BatchUpdateEnabled, common.MemoryCacheEnabled
	previousClient, previousWorker := httpClient, system_setting.WorkerUrl
	fetch := system_setting.GetFetchSetting()
	previousFetch := *fetch
	t.Cleanup(func() {
		common.QuotaRemindEnabled, common.QuotaRemindThreshold = previousEnabled, previousThreshold
		common.BatchUpdateEnabled, common.MemoryCacheEnabled = previousBatch, previousCache
		httpClient, system_setting.WorkerUrl = previousClient, previousWorker
		*fetch = previousFetch
	})
	common.QuotaRemindThreshold = 100
	common.BatchUpdateEnabled, common.MemoryCacheEnabled = false, false
	require.NoError(t, model.DB.Model(user).Update("quota", 90).Error)

	var requests, status atomic.Int32
	status.Store(http.StatusNoContent)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		w.WriteHeader(int(status.Load()))
	}))
	t.Cleanup(server.Close)
	httpClient, system_setting.WorkerUrl = server.Client(), ""
	fetch.EnableSSRFProtection = false
	info := &relaycommon.RelayInfo{
		UserId: user.Id, UserQuota: 110,
		UserSetting: dto.UserSetting{NotifyType: dto.NotifyTypeWebhook, WebhookUrl: server.URL},
	}
	claimCount := func() int64 {
		var count int64
		require.NoError(t, model.DB.Model(&model.QuotaWarningState{}).Where("user_id = ?", user.Id).Count(&count).Error)
		return count
	}
	common.QuotaRemindEnabled = false
	sendWalletQuotaReminder(info, 20, 0)
	assert.Zero(t, requests.Load())
	assert.Zero(t, claimCount())

	common.QuotaRemindEnabled = true
	off := false
	info.UserSetting.QuotaWarningEnabled = &off
	sendWalletQuotaReminder(info, 20, 0)
	assert.Zero(t, requests.Load())
	assert.Zero(t, claimCount())

	info.UserSetting.QuotaWarningEnabled = nil
	sendWalletQuotaReminder(info, 20, 0)
	assert.EqualValues(t, 1, requests.Load())
	assert.EqualValues(t, 1, claimCount())
	info.UserQuota = 90
	sendWalletQuotaReminder(info, 5, 0)
	assert.EqualValues(t, 1, requests.Load(), "remaining below the threshold does not repeat the reminder")
	common.QuotaRemindEnabled = false
	sendWalletQuotaReminder(info, 5, 0)
	assert.EqualValues(t, 1, claimCount(), "switching off does not rearm an existing cycle")

	common.QuotaRemindEnabled = true
	require.NoError(t, model.IncreaseUserQuota(user.Id, 20, true))
	require.NoError(t, model.DB.Model(user).Update("quota", 90).Error)
	assert.Zero(t, claimCount())
	status.Store(http.StatusInternalServerError)
	sendWalletQuotaReminder(info, 5, 0)
	assert.EqualValues(t, 2, requests.Load())
	assert.Zero(t, claimCount(), "a failed send releases its own claim")
	status.Store(http.StatusNoContent)
	sendWalletQuotaReminder(info, 5, 0)
	assert.EqualValues(t, 3, requests.Load(), "retrying below the threshold must still deliver")
	assert.EqualValues(t, 1, claimCount())
	sendWalletQuotaReminder(info, 5, 0)
	assert.EqualValues(t, 3, requests.Load())
}

// A subscription reminder goes out once, on the charge that takes its balance
// below the threshold. A balance already below it earns
// nothing more until a top-up lifts it back above the line. The site switch
// and the user's switch both turn reminders off; a user who never chose gets
// them.
func TestSubscriptionQuotaReminderFiresOncePerDrop(t *testing.T) {
	previousEnabled, previousThreshold := common.QuotaRemindEnabled, common.QuotaRemindThreshold
	t.Cleanup(func() {
		common.QuotaRemindEnabled, common.QuotaRemindThreshold = previousEnabled, previousThreshold
	})
	common.QuotaRemindThreshold = 1000
	on, off := true, false
	// changes move the balance from start: negative ones are charges, which
	// may remind; positive ones are top-ups. want holds one entry per charge.
	for _, tc := range []struct {
		name        string
		siteEnabled bool
		setting     dto.UserSetting
		start       int64
		changes     []int64
		want        []bool
	}{
		{
			name:        "never chosen: one reminder per drop, again after a top-up",
			siteEnabled: true,
			start:       1500,
			changes:     []int64{-400, -200, -300, +1500, -1200},
			want:        []bool{false, true, false, true},
		},
		{
			name:        "switched on with its own threshold",
			siteEnabled: true,
			setting:     dto.UserSetting{QuotaWarningEnabled: &on, QuotaWarningThreshold: 5000},
			start:       6000,
			changes:     []int64{-500, -600, -2000},
			want:        []bool{false, true, false},
		},
		{
			name:        "a charge that lands exactly on the threshold does not remind",
			siteEnabled: true,
			start:       1200,
			changes:     []int64{-200, -1},
			want:        []bool{false, true},
		},
		{
			name:        "user switched off",
			siteEnabled: true,
			setting:     dto.UserSetting{QuotaWarningEnabled: &off},
			start:       1500,
			changes:     []int64{-600},
			want:        []bool{false},
		},
		{
			name:    "site switched off",
			setting: dto.UserSetting{QuotaWarningEnabled: &on},
			start:   1500,
			changes: []int64{-600},
			want:    []bool{false},
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			common.QuotaRemindEnabled = tc.siteEnabled
			got := make([]bool, 0, len(tc.want))
			balance := tc.start
			for _, change := range tc.changes {
				if change < 0 {
					got = append(got, quotaReminderDue(tc.setting, balance, balance+change))
				}
				balance += change
			}
			assert.Equal(t, tc.want, got)
		})
	}
}

type channelEmailRecorder struct {
	recipients []string
}

func (r *channelEmailRecorder) RoundTrip(req *http.Request) (*http.Response, error) {
	var message struct{ To []string }
	if err := common.DecodeJson(req.Body, &message); err != nil {
		return nil, err
	}
	r.recipients = append(r.recipients, message.To...)
	return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`{"id":"test"}`))}, nil
}

// Channel notices go to every enabled administrator whose channel switch is
// on, in that administrator's saved language. Until an administrator chooses,
// root receives them and other administrators do not; other users never do.
func TestChannelNoticesFollowEachAdministratorsSwitch(t *testing.T) {
	previousDB := model.DB
	previousCache, previousRedis := common.MemoryCacheEnabled, common.RedisEnabled
	previousNotifyLimit := constant.NotifyLimitCount
	previousClient, previousWorker := httpClient, system_setting.WorkerUrl
	fetch := system_setting.GetFetchSetting()
	previousFetch := *fetch
	t.Cleanup(func() {
		model.DB = previousDB
		common.MemoryCacheEnabled, common.RedisEnabled = previousCache, previousRedis
		constant.NotifyLimitCount = previousNotifyLimit
		httpClient, system_setting.WorkerUrl = previousClient, previousWorker
		*fetch = previousFetch
	})
	database, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{})
	require.NoError(t, err)
	sqlDB, err := database.DB()
	require.NoError(t, err)
	sqlDB.SetMaxOpenConns(1)
	t.Cleanup(func() { require.NoError(t, sqlDB.Close()) })
	require.NoError(t, database.AutoMigrate(&model.Channel{}, &model.Ability{}, &model.User{}, &model.SystemTask{}))
	model.DB = database
	common.MemoryCacheEnabled, common.RedisEnabled = false, false
	constant.NotifyLimitCount = 100

	var mutex sync.Mutex
	received := map[string][]string{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var payload WebhookPayload
		if err := common.DecodeJson(r.Body, &payload); err == nil {
			mutex.Lock()
			recipient := strings.TrimPrefix(r.URL.Path, "/")
			received[recipient] = append(received[recipient], payload.Type+" "+payload.Title)
			mutex.Unlock()
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	t.Cleanup(server.Close)
	httpClient, system_setting.WorkerUrl = server.Client(), ""
	fetch.EnableSSRFProtection = false

	on, off := true, false
	for _, user := range []struct {
		name     string
		role     int
		status   int
		receives *bool
		language string
	}{
		{"root-never-chose", common.RoleRootUser, common.UserStatusEnabled, nil, ""},
		{"root-turned-off", common.RoleRootUser, common.UserStatusEnabled, &off, ""},
		{"admin-never-chose", common.RoleAdminUser, common.UserStatusEnabled, nil, ""},
		{"admin-turned-on", common.RoleAdminUser, common.UserStatusEnabled, &on, "zhCN"},
		{"disabled-admin-turned-on", common.RoleAdminUser, common.UserStatusDisabled, &on, ""},
		{"user-with-switch-stored-on", common.RoleCommonUser, common.UserStatusEnabled, &on, ""},
	} {
		setting, err := common.Marshal(dto.UserSetting{
			NotifyType:           dto.NotifyTypeWebhook,
			WebhookUrl:           server.URL + "/" + user.name,
			ChannelNotifyEnabled: user.receives,
			Language:             user.language,
		})
		require.NoError(t, err)
		require.NoError(t, database.Create(&model.User{Username: user.name, Role: user.role, Status: user.status, Setting: string(setting), AffCode: user.name}).Error)
	}
	channel := &model.Channel{Name: "notice-review", Key: "fixture-key", Type: 1, Status: common.ChannelStatusEnabled, Group: "default", Models: "test-model"}
	require.NoError(t, channel.Insert())

	mail := &channelEmailRecorder{}
	previousTransport := http.DefaultTransport
	http.DefaultTransport = mail
	common.OptionMapRWMutex.Lock()
	previousOptions := common.OptionMap
	common.OptionMap = map[string]string{"EmailProvider": "resend", "ResendApiKey": "test", "ResendFrom": "sender@example.com"}
	common.OptionMapRWMutex.Unlock()
	t.Cleanup(func() {
		http.DefaultTransport = previousTransport
		common.OptionMapRWMutex.Lock()
		common.OptionMap = previousOptions
		common.OptionMapRWMutex.Unlock()
	})
	root := model.User{Username: "root-mail", Email: "root@example.com", Role: common.RoleRootUser, Status: common.UserStatusEnabled, AffCode: "root-mail"}
	admin := model.User{Username: "admin-mail", Email: "admin@example.com", Role: common.RoleAdminUser, Status: common.UserStatusEnabled, AffCode: "admin-mail"}
	admin.SetSetting(dto.UserSetting{NotifyType: dto.NotifyTypeEmail, ChannelNotifyEnabled: &on})
	require.NoError(t, database.Create(&[]model.User{root, admin}).Error)
	recipients := []string{root.Email, admin.Email}

	channelErr := types.ChannelError{ChannelId: channel.Id, ChannelName: channel.Name, AutoBan: true}
	disableChannel(channelErr, "scheduled test failed", false)
	assert.Empty(t, mail.recipients)
	EnableChannel(channel.Id, "", channel.Name, false)
	assert.Empty(t, mail.recipients)
	NotifyChannelWatchers(dto.NotifyTypeChannelTest, func(lang string) (string, string) {
		return i18n.Translate(lang, i18n.MsgChannelTestCompletedSubject), i18n.Translate(lang, i18n.MsgChannelTestCompletedContent)
	})
	assert.ElementsMatch(t, recipients, mail.recipients)

	disabledType := formatNotifyType(channel.Id, common.ChannelStatusAutoDisabled)
	enabledType := formatNotifyType(channel.Id, common.ChannelStatusEnabled)
	assert.Equal(t, map[string][]string{
		"root-never-chose": {
			fmt.Sprintf(`%s Channel "notice-review" (#%d) has been disabled`, disabledType, channel.Id),
			fmt.Sprintf(`%s Channel "notice-review" (#%d) has been enabled`, enabledType, channel.Id),
			"channel_test Channel test completed",
		},
		"admin-turned-on": {
			fmt.Sprintf("%s 通道「notice-review」（#%d）已被禁用", disabledType, channel.Id),
			fmt.Sprintf("%s 通道「notice-review」（#%d）已被启用", enabledType, channel.Id),
			"channel_test 通道测试完成",
		},
	}, received)
	mail.recipients = nil
	DisableChannel(channelErr, "upstream failed")
	assert.ElementsMatch(t, recipients, mail.recipients)
	mail.recipients = nil
	EnableChannel(channel.Id, "", channel.Name, true)
	assert.ElementsMatch(t, recipients, mail.recipients)
}
