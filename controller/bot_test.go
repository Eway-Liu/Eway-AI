package controller

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// These tests run on SQLite by default and on the engine TEST_SECURITY_DIALECT
// names when it is set, like the other account security tests.

const (
	botTestQQ     = "485200001"
	botTestIssuer = 1 // the first user of every test stands in for the bot's account
)

func botRequest(method, path, qq string, handler gin.HandlerFunc) *httptest.ResponseRecorder {
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Request = httptest.NewRequest(method, path, nil)
	c.Request.Header.Set("X-QQ", qq)
	c.Set("id", botTestIssuer)
	c.Set("role", common.RoleAdminUser)
	c.Set("use_access_token", true)
	handler(c)
	return response
}

func botData(t *testing.T, response *httptest.ResponseRecorder) string {
	t.Helper()
	var result securityEnrollmentResponse
	require.NoError(t, common.Unmarshal(response.Body.Bytes(), &result))
	require.True(t, result.Success, response.Body.String())
	return string(result.Data)
}

func createBotTestUser(t *testing.T, username string, updates map[string]any) (*model.User, service.AuthIdentity) {
	t.Helper()
	user := &model.User{Username: username, Password: "unused-hash", AffCode: username, Role: common.RoleCommonUser, Status: common.UserStatusEnabled, Group: "default", AuthVersion: 1}
	require.NoError(t, model.DB.Create(user).Error)
	require.NoError(t, model.PublishUserAuthCache(user.Id))
	bundle, err := service.CreateLoginSession(user.Id, "password", "127.0.0.1", "bot-test")
	require.NoError(t, err)
	identity, err := service.ParseAccessToken(bundle.AccessToken)
	require.NoError(t, err)
	if updates != nil {
		require.NoError(t, model.DB.Model(user).Updates(updates).Error)
	}
	return user, identity
}

func bindTestQQ(t *testing.T, identity service.AuthIdentity, qq string) {
	t.Helper()
	code, err := model.CreateQQBindCode(identity.UserID, qq)
	require.NoError(t, err)
	require.NoError(t, model.BindQQForSession(identity, code))
}

func assertQQOwner(t *testing.T, qq string, userID int) {
	t.Helper()
	owner, err := model.GetUserByQQ(qq)
	if userID == 0 {
		assert.ErrorIs(t, err, gorm.ErrRecordNotFound)
		return
	}
	require.NoError(t, err)
	assert.Equal(t, userID, owner.Id)
	assert.Empty(t, owner.Password)
}

func qqBindProof(t *testing.T, identity service.AuthIdentity, provider, code string) string {
	t.Helper()
	context, err := common.Marshal(service.AccountBindingContext{Provider: provider, Code: code})
	require.NoError(t, err)
	return issueSecurityEnrollmentProof(t, identity, service.VerificationOperation{Scope: service.VerificationScopeAccountBind, Context: context}, service.VerificationMethodPassword)
}

func TestBotQQBinding(t *testing.T) {
	first, firstIdentity := setupSecurityEnrollmentTest(t)
	second, secondIdentity := createBotTestUser(t, "second-user", nil)

	code, err := model.CreateQQBindCode(botTestIssuer, botTestQQ)
	require.NoError(t, err)
	var stored model.AuthFlow
	require.NoError(t, model.DB.Last(&stored).Error)
	assert.NotContains(t, stored.TokenHash+stored.Payload, code, "only the hash of a code may be stored")
	assert.WithinDuration(t, time.Now().Add(10*time.Minute), stored.ExpiresAt, time.Minute)

	assert.ErrorIs(t, model.BindQQForSession(firstIdentity, "wrong-code"), model.ErrAuthFlowInvalid)
	require.NoError(t, model.BindQQForSession(firstIdentity, " "+code+"\n"), "whitespace copied from QQ must not matter")
	assertQQOwner(t, botTestQQ, first.Id)
	assert.ErrorIs(t, model.BindQQForSession(secondIdentity, code), model.ErrAuthFlowConsumed)

	// The QQ belongs to someone else: refused, and the code stays usable.
	code, err = model.CreateQQBindCode(botTestIssuer, botTestQQ)
	require.NoError(t, err)
	assert.ErrorIs(t, model.BindQQForSession(secondIdentity, code), model.ErrExternalIdentityAlreadyClaimed)
	require.NoError(t, model.UnbindQQForSession(firstIdentity))
	require.NoError(t, model.BindQQForSession(secondIdentity, code))
	assertQQOwner(t, botTestQQ, second.Id)

	// An account must unbind before it takes another QQ.
	other, err := model.CreateQQBindCode(botTestIssuer, "485200002")
	require.NoError(t, err)
	assert.ErrorIs(t, model.BindQQForSession(secondIdentity, other), model.ErrAccountBindingChanged)
	assertQQOwner(t, "485200002", 0)

	require.NoError(t, model.DB.Model(&model.AuthFlow{}).Where("payload = ?", "485200002").Update("expires_at", time.Now().Add(-time.Second)).Error)
	assert.ErrorIs(t, model.BindQQForSession(firstIdentity, other), model.ErrAuthFlowExpired)
}

func TestBotQQBindingConcurrentCodeHasOneWinner(t *testing.T) {
	first, firstIdentity := setupSecurityEnrollmentTest(t)
	second, secondIdentity := createBotTestUser(t, "second-user", nil)
	code, err := model.CreateQQBindCode(botTestIssuer, botTestQQ)
	require.NoError(t, err)
	var results [2]error
	var group sync.WaitGroup
	for i, identity := range []service.AuthIdentity{firstIdentity, secondIdentity} {
		group.Go(func() { results[i] = model.BindQQForSession(identity, code) })
	}
	group.Wait()
	winner, loser := first.Id, results[1]
	if results[0] != nil {
		winner, loser = second.Id, results[0]
		require.NoError(t, results[1])
	}
	assert.ErrorIs(t, loser, model.ErrAuthFlowConsumed)
	assertQQOwner(t, botTestQQ, winner)
}

func TestBotQQBindCodeLimitHoldsForConcurrentRequests(t *testing.T) {
	setupSecurityEnrollmentTest(t)
	var results [20]error
	var group sync.WaitGroup
	for i := range results {
		group.Go(func() { _, results[i] = model.CreateQQBindCode(botTestIssuer, botTestQQ) })
	}
	group.Wait()
	issued := 0
	for _, err := range results {
		if err == nil {
			issued++
			continue
		}
		assert.ErrorIs(t, err, model.ErrQQBindCodeLimit)
	}
	assert.Equal(t, 5, issued)
}

func TestBotQQBindCodeEndpoint(t *testing.T) {
	_, identity := setupSecurityEnrollmentTest(t)
	require.NoError(t, model.DB.Model(&model.User{}).Where("id = ?", identity.UserID).Update("username", "eway123").Error)
	for _, qq := range []string{"", "1234", "0123456", "1234567890123", "12345a", "485200001\n"} {
		assert.Equal(t, http.StatusBadRequest, botRequest("POST", "/api/bot/qq/bind-code", qq, CreateQQBindCode).Code, "%q", qq)
	}

	var issued struct {
		Bound bool   `json:"bound"`
		Code  string `json:"code"`
	}
	for range 5 {
		require.NoError(t, common.UnmarshalJsonStr(botData(t, botRequest("POST", "/api/bot/qq/bind-code", botTestQQ, CreateQQBindCode)), &issued))
		assert.False(t, issued.Bound)
		assert.Len(t, issued.Code, 43)
	}
	limited := botRequest("POST", "/api/bot/qq/bind-code", botTestQQ, CreateQQBindCode)
	assert.Equal(t, http.StatusTooManyRequests, limited.Code)
	assert.Contains(t, limited.Body.String(), `"code":"QQ_BIND_CODE_LIMIT"`)
	botData(t, botRequest("POST", "/api/bot/qq/bind-code", "485200002", CreateQQBindCode))

	// Codes issued more than an hour ago, so expired 50 minutes ago, no longer count.
	require.NoError(t, model.DB.Model(&model.AuthFlow{}).Where("payload = ?", botTestQQ).Update("expires_at", time.Now().Add(-51*time.Minute)).Error)
	require.NoError(t, common.UnmarshalJsonStr(botData(t, botRequest("POST", "/api/bot/qq/bind-code", botTestQQ, CreateQQBindCode)), &issued))
	require.NoError(t, model.BindQQForSession(identity, issued.Code))
	assert.JSONEq(t, `{"bound":true,"username":"ew***23"}`, botData(t, botRequest("POST", "/api/bot/qq/bind-code", botTestQQ, CreateQQBindCode)))
}

func TestBotUsernameMask(t *testing.T) {
	for username, want := range map[string]string{
		"eway123": "ew***23", "abcde": "ab***de", "abcd": "a***", "a": "a***", "测试用户名称": "测试***名称", "": "***",
	} {
		assert.Equal(t, want, maskUsername(username))
	}
}

func TestBotQQBindingRequiresProof(t *testing.T) {
	user, identity := setupSecurityEnrollmentTest(t)
	code, err := model.CreateQQBindCode(botTestIssuer, botTestQQ)
	require.NoError(t, err)
	body := `{"code":" ` + code + ` "}`
	for name, proof := range map[string]string{
		"missing":        "",
		"another method": qqBindProof(t, identity, "wechat", code),
		"another code":   qqBindProof(t, identity, "qq", "another-code"),
	} {
		response := securityEnrollmentRequest("POST", "/api/user/qq/bind", body, proof, identity, BindQQ)
		assert.Equal(t, http.StatusForbidden, response.Code, name)
	}
	assertQQOwner(t, botTestQQ, 0)

	response := securityEnrollmentRequest("POST", "/api/user/qq/bind", body, qqBindProof(t, identity, "qq", code), identity, BindQQ)
	assert.JSONEq(t, `{"notification_warning":false}`, botData(t, response))
	assertQQOwner(t, botTestQQ, user.Id)
	profile := securityEnrollmentRequest("GET", "/api/user/self", "", "", identity, GetSelf)
	assert.Contains(t, profile.Body.String(), `"qq_id":"`+botTestQQ+`"`)

	assert.Equal(t, http.StatusForbidden, securityEnrollmentRequest("DELETE", "/api/user/qq/bind", "", "", identity, UnbindQQ).Code)
	assertQQOwner(t, botTestQQ, user.Id)

	// A failed attempt tells the user what to do next.
	_, otherIdentity := createBotTestUser(t, "other-user", nil)
	used := securityEnrollmentRequest("POST", "/api/user/qq/bind", body, qqBindProof(t, otherIdentity, "qq", code), otherIdentity, BindQQ)
	assert.Contains(t, used.Body.String(), "The code is incorrect or has expired. Get a new one in QQ.")
	fresh, err := model.CreateQQBindCode(botTestIssuer, botTestQQ)
	require.NoError(t, err)
	taken := securityEnrollmentRequest("POST", "/api/user/qq/bind", `{"code":"`+fresh+`"}`, qqBindProof(t, otherIdentity, "qq", fresh), otherIdentity, BindQQ)
	assert.Contains(t, taken.Body.String(), "This QQ is already bound to another account.")
}

func TestBotQQUnbinding(t *testing.T) {
	user, identity := setupSecurityEnrollmentTest(t)
	unbindProof := func(identity service.AuthIdentity) string {
		return issueSecurityEnrollmentProof(t, identity, service.VerificationOperation{Scope: service.VerificationScopeAccountUnbind, Context: []byte(`{"provider":"qq"}`)}, service.VerificationMethodPassword)
	}

	assert.JSONEq(t, `{"bound":false}`, botData(t, botRequest("DELETE", "/api/bot/qq/binding", botTestQQ, UnbindQQByBot)))
	bindTestQQ(t, identity, botTestQQ)
	assert.JSONEq(t, `{"bound":true}`, botData(t, botRequest("DELETE", "/api/bot/qq/binding", botTestQQ, UnbindQQByBot)))
	assertQQOwner(t, botTestQQ, 0)

	bindTestQQ(t, identity, botTestQQ)
	botData(t, securityEnrollmentRequest("DELETE", "/api/user/qq/bind", "", unbindProof(identity), identity, UnbindQQ))
	assertQQOwner(t, botTestQQ, 0)
	again := securityEnrollmentRequest("DELETE", "/api/user/qq/bind", "", unbindProof(identity), identity, UnbindQQ)
	assert.Contains(t, again.Body.String(), "ACCOUNT_SECURITY_STATE_CHANGED")

	bindTestQQ(t, identity, botTestQQ)
	admin, adminIdentity := createBotTestUser(t, "root-user", map[string]any{"role": common.RoleRootUser})
	context, err := common.Marshal(service.AdminUserBindingContext{UserID: user.Id, BindingType: "qq"})
	require.NoError(t, err)
	proof := issueSecurityEnrollmentProof(t, adminIdentity, service.VerificationOperation{Scope: service.VerificationScopeAdminUserBindingClear, Context: context}, service.VerificationMethodPassword)
	params := gin.Params{{Key: "id", Value: strconv.Itoa(user.Id)}, {Key: "binding_type", Value: "qq"}}
	shown := adminUserRequest("GET", "/api/user/:id", "", "", adminIdentity, common.RoleRootUser, params, GetUser)
	assert.Contains(t, shown.Body.String(), `"qq_id":"`+botTestQQ+`"`)
	cleared := adminUserRequest("DELETE", "/api/user/:id/bindings/:binding_type", "", proof, adminIdentity, common.RoleRootUser, params, AdminClearUserBinding)
	assert.Contains(t, cleared.Body.String(), `"success":true`)
	assertQQOwner(t, botTestQQ, 0)
	require.NotZero(t, admin.Id)

	// A disabled account looks unbound.
	bindTestQQ(t, identity, botTestQQ)
	require.NoError(t, model.DB.Model(user).Update("status", common.UserStatusDisabled).Error)
	assert.JSONEq(t, `{"bound":false}`, botData(t, botRequest("DELETE", "/api/bot/qq/binding", botTestQQ, UnbindQQByBot)))
	require.NoError(t, model.DB.Model(user).Update("status", common.UserStatusEnabled).Error)
	assertQQOwner(t, botTestQQ, user.Id)

	// Deleting the account frees its QQ for a new one.
	_, err = user.Delete()
	require.NoError(t, err)
	successor, successorIdentity := createBotTestUser(t, "successor", nil)
	bindTestQQ(t, successorIdentity, botTestQQ)
	assertQQOwner(t, botTestQQ, successor.Id)
}

func TestUserListsShowBoundQQ(t *testing.T) {
	user, identity := setupSecurityEnrollmentTest(t)
	other, _ := createBotTestUser(t, "other-user", nil)
	bindTestQQ(t, identity, botTestQQ)
	require.NoError(t, model.DB.Create(&model.ExternalIdentityClaim{Provider: model.ExternalIdentityProviderTelegram, Subject: "987654321", UserId: other.Id}).Error)

	for name, handler := range map[string]gin.HandlerFunc{"list": GetAllUsers, "search": SearchUsers} {
		response := adminUserRequest("GET", "/api/user/", "", "", identity, common.RoleRootUser, nil, handler)
		var body struct {
			Data struct {
				Items []struct {
					Id   int    `json:"id"`
					QQId string `json:"qq_id"`
				} `json:"items"`
			} `json:"data"`
		}
		require.NoError(t, common.Unmarshal(response.Body.Bytes(), &body), name)
		shown := map[int]string{}
		for _, item := range body.Data.Items {
			shown[item.Id] = item.QQId
		}
		assert.Equal(t, map[int]string{user.Id: botTestQQ, other.Id: ""}, shown, name)
	}
}

func TestBotQQUnbindContextNamesOneBinding(t *testing.T) {
	for context, valid := range map[string]bool{
		`{"provider":"qq"}`: true, `{"provider_id":3}`: true,
		`{"provider":"wechat"}`: false, `{"provider":"qq","provider_id":3}`: false, `{"provider_id":0}`: false, `{}`: false,
	} {
		_, err := service.BindVerificationOperation(service.VerificationOperation{Scope: service.VerificationScopeAccountUnbind, Context: []byte(context)})
		assert.Equal(t, valid, err == nil, context)
	}
}

func TestBotQQAuditAndMail(t *testing.T) {
	user, identity := setupSecurityEnrollmentTest(t)
	mailbox := newSecurityMailbox(t)
	require.NoError(t, model.DB.Model(user).Updates(map[string]any{"email": "owner@example.com", "setting": `{"language":"zh-CN"}`}).Error)
	code, err := model.CreateQQBindCode(botTestIssuer, botTestQQ)
	require.NoError(t, err)
	botData(t, securityEnrollmentRequest("POST", "/api/user/qq/bind", `{"code":"`+code+`"}`, qqBindProof(t, identity, "qq", code), identity, BindQQ))
	botData(t, botRequest("DELETE", "/api/bot/qq/binding", botTestQQ, UnbindQQByBot))

	var audits []model.AuditLog
	require.NoError(t, model.LOG_DB.Where("user_id = ?", user.Id).Order("id").Find(&audits).Error)
	require.Len(t, audits, 2)
	assert.Equal(t, "user.binding_bind", audits[0].Action)
	assert.Equal(t, "user.binding_unbind", audits[1].Action)
	assert.Empty(t, audits[1].Ip, "the owner must not see the bot's address")
	encoded, err := common.Marshal(audits)
	require.NoError(t, err)
	assert.Contains(t, string(encoded), `"source":"bot"`)
	assert.NotContains(t, string(encoded), code)

	mailbox.mutex.Lock()
	defer mailbox.mutex.Unlock()
	mail := strings.Join(mailbox.mail["owner@example.com"], "\n")
	assert.Len(t, mailbox.mail["owner@example.com"], 2)
	assert.Contains(t, mail, "已绑定 QQ")
	assert.Contains(t, mail, "已解绑 QQ")
	assert.NotContains(t, mail, code)
}

func TestBotOfflineNoticeGoesToTheTokenOwner(t *testing.T) {
	owner, _ := setupSecurityEnrollmentTest(t)
	require.Equal(t, botTestIssuer, owner.Id)
	createBotTestUser(t, "other-admin", map[string]any{"email": "other@example.com", "role": common.RoleAdminUser})
	mailbox := newSecurityMailbox(t)
	require.NoError(t, model.DB.Model(owner).Updates(map[string]any{"email": "owner@example.com", "setting": `{"language":"zh-CN"}`}).Error)
	limit, minutes := constant.NotifyLimitCount, constant.NotificationLimitDurationMinute
	constant.NotifyLimitCount, constant.NotificationLimitDurationMinute = 1, 10
	t.Cleanup(func() { constant.NotifyLimitCount, constant.NotificationLimitDurationMinute = limit, minutes })

	assert.JSONEq(t, `{"notified":true}`, botData(t, botRequest("POST", "/api/bot/qq-offline", "", NotifyBotOffline)))
	// The bot retries until it is told of a success, so a notice that was not
	// sent must not look like one.
	assert.Contains(t, botRequest("POST", "/api/bot/qq-offline", "", NotifyBotOffline).Body.String(), `"success":false`)

	mailbox.mutex.Lock()
	defer mailbox.mutex.Unlock()
	assert.Empty(t, mailbox.mail["other@example.com"])
	require.Len(t, mailbox.mail["owner@example.com"], 1)
	mail := mailbox.mail["owner@example.com"][0]
	assert.Contains(t, mail, "QQ 机器人已掉线")
	assert.NotContains(t, mail, "查看渠道", "the notice is not about a channel")
}

// setupBotDataTest adds the tables behind the bot's figures and keeps the
// usage logs in the main database, as on a site without a separate log store.
func setupBotDataTest(t *testing.T) (*model.User, service.AuthIdentity) {
	t.Helper()
	user, identity := setupSecurityEnrollmentTest(t)
	require.NoError(t, model.DB.AutoMigrate(&model.Log{}, &model.Token{}, &model.TopUp{}, &model.UserSubscription{}, &model.PerfMetric{}))
	t.Setenv("LOG_SQL_DSN", "")
	require.NoError(t, model.InitLogDB())
	display, quotaPerUnit := *operation_setting.GetGeneralSetting(), common.QuotaPerUnit
	operation_setting.GetGeneralSetting().QuotaDisplayType = operation_setting.QuotaDisplayTypeUSD
	common.QuotaPerUnit = 500000
	t.Cleanup(func() { *operation_setting.GetGeneralSetting(), common.QuotaPerUnit = display, quotaPerUnit })
	return user, identity
}

func createBotLogs(t *testing.T, logs ...model.Log) {
	t.Helper()
	for i := range logs {
		if logs[i].Type == 0 {
			logs[i].Type = model.LogTypeConsume
		}
	}
	require.NoError(t, model.LOG_DB.Create(&logs).Error)
}

func TestBotDataEndpointsHideUnboundAccounts(t *testing.T) {
	user, identity := setupBotDataTest(t)
	for path, handler := range map[string]gin.HandlerFunc{"/api/bot/qq/account": GetBotAccount, "/api/bot/qq/usage?period=today": GetBotUsage} {
		assert.JSONEq(t, `{"bound":false}`, botData(t, botRequest("GET", path, botTestQQ, handler)), path)
		assert.Equal(t, http.StatusBadRequest, botRequest("GET", path, "", handler).Code, path)
	}
	bindTestQQ(t, identity, botTestQQ)
	require.NoError(t, model.DB.Model(user).Update("status", common.UserStatusDisabled).Error)
	assert.JSONEq(t, `{"bound":false}`, botData(t, botRequest("GET", "/api/bot/qq/account", botTestQQ, GetBotAccount)))
}

func TestBotAccount(t *testing.T) {
	user, identity := setupBotDataTest(t)
	bindTestQQ(t, identity, botTestQQ)
	require.NoError(t, model.DB.Model(user).Update("quota", 64180000).Error)
	now := time.Now().In(time.FixedZone("Beijing", 8*3600))
	month := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).Unix()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()).Unix()
	createBotLogs(t,
		model.Log{UserId: user.Id, CreatedAt: month - 1, Quota: 50000000},
		model.Log{UserId: user.Id, CreatedAt: month, Quota: 500000},
		model.Log{UserId: user.Id, CreatedAt: today, Quota: 1000000},
		model.Log{UserId: user.Id, CreatedAt: today, Quota: 9000000, Type: model.LogTypeRefund},
		model.Log{UserId: user.Id + 1, CreatedAt: today, Quota: 7000000},
	)
	tokens := []model.Token{
		{UserId: user.Id, Key: "unlimited", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true},
		{UserId: user.Id, Key: "limited", Status: common.TokenStatusEnabled, ExpiredTime: now.Unix() + 3600, RemainQuota: 1},
		{UserId: user.Id, Key: "disabled", Status: common.TokenStatusDisabled, ExpiredTime: -1, UnlimitedQuota: true},
		{UserId: user.Id, Key: "expired", Status: common.TokenStatusEnabled, ExpiredTime: now.Unix() - 1, UnlimitedQuota: true},
		{UserId: user.Id, Key: "exhausted", Status: common.TokenStatusEnabled, ExpiredTime: -1},
		{UserId: user.Id, Key: "deleted", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true},
		{UserId: user.Id + 1, Key: "other", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true},
	}
	require.NoError(t, model.DB.Create(&tokens).Error)
	require.NoError(t, model.DB.Delete(&tokens[5]).Error)

	spentToday := "$2.00"
	if today == month {
		spentToday = "$3.00"
	}
	assert.JSONEq(t, `{"bound":true,"username":"enrollment-user","user_id":`+strconv.Itoa(user.Id)+`,"balance":"$128.36","today":"`+spentToday+`","month":"$3.00","active_tokens":2}`,
		botData(t, botRequest("GET", "/api/bot/qq/account", botTestQQ, GetBotAccount)))
}

func TestBotUsagePeriods(t *testing.T) {
	for _, test := range []struct{ now, period, start, end string }{
		{"2026-12-26 23:59", "today", "2026-12-26", "2026-12-27"},
		{"2026-12-26 00:00", "yesterday", "2026-12-25", "2026-12-26"},
		{"2026-12-26 12:00", "week", "2026-12-21", "2026-12-27"},
		{"2026-12-26 12:00", "month", "2026-12-01", "2026-12-27"},
		{"2026-12-21 00:00", "week", "2026-12-21", "2026-12-22"},      // Monday
		{"2026-12-27 12:00", "week", "2026-12-21", "2026-12-28"},      // Sunday
		{"2027-01-01 00:00", "month", "2027-01-01", "2027-01-02"},     // first day of a month
		{"2027-01-01 00:00", "yesterday", "2026-12-31", "2027-01-01"}, // across a year
		{"2027-01-01 00:00", "week", "2026-12-28", "2027-01-02"},      // a week from last month
	} {
		now, err := time.ParseInLocation("2006-01-02 15:04", test.now, botTimeZone)
		require.NoError(t, err)
		// The server's own time zone must not matter.
		start, end, ok := botUsagePeriod(test.period, now.UTC())
		require.True(t, ok)
		assert.Equal(t, test.start, start.Format(time.DateOnly), "%s %s", test.now, test.period)
		assert.Equal(t, test.end, end.Format(time.DateOnly), "%s %s", test.now, test.period)
	}
	_, _, ok := botUsagePeriod("year", time.Now())
	assert.False(t, ok)
}

func TestBotUsage(t *testing.T) {
	user, identity := setupBotDataTest(t)
	bindTestQQ(t, identity, botTestQQ)
	path := "/api/bot/qq/usage?period="
	assert.Equal(t, http.StatusBadRequest, botRequest("GET", path+"year", botTestQQ, GetBotUsage).Code)
	assert.Equal(t, http.StatusBadRequest, botRequest("GET", "/api/bot/qq/usage", botTestQQ, GetBotUsage).Code)
	assert.JSONEq(t, `{"bound":true,"requests":0,"input_tokens":0,"output_tokens":0,"cache_read_tokens":0,"quota":"$0.00","families":[]}`,
		botData(t, botRequest("GET", path+"today", botTestQQ, GetBotUsage)))

	today, _, _ := botUsagePeriod("today", time.Now())
	at := today.Unix()
	createBotLogs(t,
		model.Log{UserId: user.Id, CreatedAt: at, ModelName: "gpt-6.2-sol", Quota: 1000000, PromptTokens: 100, CompletionTokens: 10, Other: `{"cache_tokens":80}`},
		model.Log{UserId: user.Id, CreatedAt: at, ModelName: "openai/gpt-6", Quota: 500000, PromptTokens: 50, CompletionTokens: 5},
		model.Log{UserId: user.Id, CreatedAt: at, ModelName: "claude-x", Quota: 500000, PromptTokens: 7, CompletionTokens: 3},
		model.Log{UserId: user.Id, CreatedAt: at, ModelName: "deepseek-free"},
		model.Log{UserId: user.Id, CreatedAt: at - 1, ModelName: "gpt-6", Quota: 4000000},
		model.Log{UserId: user.Id + 1, CreatedAt: at, ModelName: "gpt-6", Quota: 4000000},
	)
	assert.JSONEq(t, `{"bound":true,"requests":4,"input_tokens":157,"output_tokens":18,"cache_read_tokens":80,"quota":"$4.00",
		"families":[{"name":"GPT","quota":"$3.00","share":75},{"name":"Claude","quota":"$1.00","share":25}]}`,
		botData(t, botRequest("GET", path+"today", botTestQQ, GetBotUsage)))
	assert.JSONEq(t, `{"bound":true,"requests":1,"input_tokens":0,"output_tokens":0,"cache_read_tokens":0,"quota":"$8.00","families":[{"name":"GPT","quota":"$8.00","share":100}]}`,
		botData(t, botRequest("GET", path+"yesterday", botTestQQ, GetBotUsage)))
}

func TestBotModelFamily(t *testing.T) {
	for name, want := range map[string]string{
		"gpt-6.2-sol": "GPT", "o3": "GPT", "codex-mini": "GPT", "openai/GPT-6": "GPT", "chatgpt-image": "GPT", "claude-x": "Claude",
		"deepseek-v4": "DeepSeek", "vendor/a/qwen3": "Qwen", "MiniMax-M3": "MiniMax", "flux-pro": "其他", "": "其他",
	} {
		assert.Equal(t, want, botModelFamily(name), name)
	}
}

func TestBotMoney(t *testing.T) {
	setupBotDataTest(t)
	setting, rate := operation_setting.GetGeneralSetting(), operation_setting.USDExchangeRate
	operation_setting.USDExchangeRate = 7
	t.Cleanup(func() { operation_setting.USDExchangeRate = rate })
	setting.CustomCurrencySymbol, setting.CustomCurrencyExchangeRate = "E", 10
	for _, test := range []struct {
		display string
		quota   int
		want    string
	}{
		{operation_setting.QuotaDisplayTypeUSD, 6200000, "$12.40"},
		{operation_setting.QuotaDisplayTypeUSD, -175000, "-$0.35"},
		{operation_setting.QuotaDisplayTypeUSD, -1, "$0.00"},
		{operation_setting.QuotaDisplayTypeCNY, 500000, "¥7.00"},
		{operation_setting.QuotaDisplayTypeCustom, 500000, "E10.00"},
		{operation_setting.QuotaDisplayTypeTokens, 6200000, "6200000"},
	} {
		setting.QuotaDisplayType = test.display
		assert.Equal(t, test.want, botMoney(int64(test.quota)))
	}
}

func TestBotGroupErrors(t *testing.T) {
	setupBotDataTest(t)
	now := time.Now().Unix()
	log := func(createdAt int64, group string, channel int, other string) model.Log {
		return model.Log{UserId: 1, Username: "private-user", ModelName: "private-model", CreatedAt: createdAt, Group: group, ChannelId: channel, Other: other}
	}
	createBotLogs(t,
		// A request a retry recovered still counts against the failed channel.
		log(now-60, "codex", 7, `{"outcome":{"status":"success"},"admin_info":{"attempt_errors":[{"channel_id":48,"status_code":503,"message":"private-error"}]}}`),
		// The last attempt is also the outcome; it counts once.
		log(now-60, "codex", 48, `{"outcome":{"status":"failure","status_code":503},"admin_info":{"attempt_errors":[{"channel_id":9,"status_code":429},{"channel_id":48,"status_code":503}]}}`),
		log(now-60, "codex", 9, `{"outcome":{"status":"failure","reason":"stream_truncated"}}`),
		log(now-60, "codex", 0, `{"outcome":{"status":"failure","status_code":503}}`),
		log(now-60, "codex", 7, `{"outcome":{"status":"success"}}`),
		log(now-60, "codex", 7, `{"outcome":{"status":"failure","reason":"client_cancelled","status_code":499}}`),
		log(now-60, "claude", 48, `{"outcome":{"status":"failure","status_code":500}}`),
		log(now-16*60, "codex", 48, `{"outcome":{"status":"failure","status_code":500}}`),
	)
	path := "/api/bot/group-errors?minutes=15&group="
	assert.JSONEq(t, `{"channels":[{"id":9,"errors":2},{"id":48,"errors":2}],"status_codes":{"503":3,"429":1}}`, botData(t, botRequest("GET", path+"codex", "", GetBotGroupErrors)))
	assert.JSONEq(t, `{"channels":[],"status_codes":{}}`, botData(t, botRequest("GET", path+"quiet", "", GetBotGroupErrors)))
	for _, query := range []string{"group=codex", "group=codex&minutes=0", "group=codex&minutes=181", "group=codex&minutes=x", "minutes=15"} {
		assert.Equal(t, http.StatusBadRequest, botRequest("GET", "/api/bot/group-errors?"+query, "", GetBotGroupErrors).Code, query)
	}
}

func TestBotLowBalance(t *testing.T) {
	setupBotDataTest(t)
	enabled, threshold := common.QuotaRemindEnabled, common.QuotaRemindThreshold
	common.QuotaRemindEnabled, common.QuotaRemindThreshold = true, 2500000
	t.Cleanup(func() { common.QuotaRemindEnabled, common.QuotaRemindThreshold = enabled, threshold })
	ids := map[string]int{}
	for i, account := range []struct {
		name    string
		updates map[string]any
	}{
		{"low", map[string]any{"quota": 2430000}},
		{"at-threshold", map[string]any{"quota": 2500000}},
		{"own-threshold", map[string]any{"quota": 4000000, "setting": `{"quota_warning_threshold":5000000}`}},
		{"own-lower", map[string]any{"quota": 2000000, "setting": `{"quota_warning_threshold":500000}`}},
		{"reminders-off", map[string]any{"quota": 1, "setting": `{"quota_warning_enabled":false}`}},
		{"subscribed", map[string]any{"quota": 1}},
		{"disabled", map[string]any{"quota": 1}},
	} {
		user, identity := createBotTestUser(t, account.name, account.updates)
		bindTestQQ(t, identity, strconv.Itoa(700001+i))
		ids[account.name] = user.Id
	}
	createBotTestUser(t, "unbound", map[string]any{"quota": 1})
	require.NoError(t, model.DB.Model(&model.User{}).Where("id = ?", ids["disabled"]).Update("status", common.UserStatusDisabled).Error)
	subscription := model.UserSubscription{UserId: ids["subscribed"], Status: "active", EndTime: time.Now().Unix() + 3600}
	require.NoError(t, model.DB.Create(&subscription).Error)

	list := func() string { return botData(t, botRequest("GET", "/api/bot/qq/low-balance", "", GetBotLowBalance)) }
	low := `{"qq":"700001","balance":"$4.86","threshold":"$5.00"},{"qq":"700003","balance":"$8.00","threshold":"$10.00"}`
	assert.JSONEq(t, `{"users":[`+low+`]}`, list())
	require.NoError(t, model.DB.Model(&subscription).Update("end_time", time.Now().Unix()-1).Error)
	assert.JSONEq(t, `{"users":[`+low+`,{"qq":"700006","balance":"$0.00","threshold":"$5.00"}]}`, list())
	common.QuotaRemindEnabled = false
	assert.JSONEq(t, `{"users":[]}`, list())
}

func TestBotReport(t *testing.T) {
	user, _ := setupBotDataTest(t)
	require.NoError(t, model.DB.Model(user).Update("created_at", 1).Error)
	today, _, _ := botUsagePeriod("today", time.Now())
	day := today.AddDate(0, 0, -1)
	date, start, end := day.Format(time.DateOnly), day.Unix(), today.Unix()
	path := "/api/bot/report?date="
	for _, invalid := range []string{"", "2026-2-1", "yesterday", today.Format(time.DateOnly), today.AddDate(0, 0, 1).Format(time.DateOnly)} {
		assert.Equal(t, http.StatusBadRequest, botRequest("GET", path+invalid, "", GetBotReport).Code, invalid)
	}
	assert.JSONEq(t, `{"date":"`+date+`","topups":[],"quota":"$0.00","quota_change":null,"requests":0,"requests_change":null,"failure_rate":null,"tokens":0,"new_users":0,"active_users":0,"models":[]}`,
		botData(t, botRequest("GET", path+date, "", GetBotReport)))

	createBotTestUser(t, "new-user", map[string]any{"created_at": start})
	createBotTestUser(t, "newer-user", map[string]any{"created_at": end})
	topUps := []model.TopUp{
		{TradeNo: "a", PaymentMethod: "alipay", Money: 0.1, CompleteTime: start, Status: common.TopUpStatusSuccess},
		{TradeNo: "b", PaymentMethod: "alipay", Money: 0.2, CompleteTime: end - 1, Status: common.TopUpStatusSuccess},
		{TradeNo: "c", PaymentMethod: "stripe", Money: 20, CompleteTime: start, Status: common.TopUpStatusSuccess},
		{TradeNo: "d", PaymentMethod: "alipay", Money: 50, CreateTime: start, Status: common.TopUpStatusPending},
		{TradeNo: "e", PaymentMethod: "alipay", Money: 50, CreateTime: start, CompleteTime: end, Status: common.TopUpStatusSuccess},
		{TradeNo: "f", PaymentMethod: model.PaymentMethodBalance, Money: 50, CompleteTime: start, Status: common.TopUpStatusSuccess},
	}
	require.NoError(t, model.DB.Create(&topUps).Error)
	createBotLogs(t,
		model.Log{UserId: 1, CreatedAt: start - 1, ModelName: "gpt-6", TokenId: 1, Quota: 1000000},
		model.Log{UserId: 1, CreatedAt: start - 1, ModelName: "gpt-6", TokenId: 1},
		model.Log{UserId: 1, CreatedAt: start - 1, ModelName: "gpt-6", TokenId: 1},
		model.Log{UserId: 1, CreatedAt: start, ModelName: "a", TokenId: 1, Quota: 500000, PromptTokens: 500, CompletionTokens: 100},
		// A user's own key may be named like a channel test.
		model.Log{UserId: 2, CreatedAt: end - 1, ModelName: "b", TokenId: 2, TokenName: "Model test", Quota: 620000, PromptTokens: 200},
		model.Log{UserId: 1, CreatedAt: start, ModelName: "c", TokenId: 1, PromptTokens: 100},
		model.Log{UserId: 3, CreatedAt: start, ModelName: "d", TokenId: 3, PromptTokens: 60},
		model.Log{UserId: 1, CreatedAt: start, ModelName: "e", TokenId: 1, PromptTokens: 30},
		model.Log{UserId: 1, CreatedAt: start, ModelName: "f", TokenId: 1, PromptTokens: 10},
		model.Log{UserId: 1, CreatedAt: start, ModelName: "a", TokenName: "Model test", Quota: 9000000, PromptTokens: 9000},
		model.Log{UserId: 9, CreatedAt: end, ModelName: "a", TokenId: 9, Quota: 9000000, PromptTokens: 9000},
	)
	metrics := []model.PerfMetric{
		{ModelName: "a", Group: "default", BucketTs: start, RequestCount: 900, SuccessCount: 890},
		{ModelName: "b", Group: "vip", BucketTs: end - 3600, RequestCount: 100, SuccessCount: 97},
		{ModelName: "a", Group: "default", BucketTs: end, RequestCount: 100},
	}
	require.NoError(t, model.DB.Create(&metrics).Error)
	assert.JSONEq(t, `{"date":"`+date+`","topups":[{"payment_method":"alipay","money":0.3,"count":2},{"payment_method":"stripe","money":20,"count":1}],
		"quota":"$2.24","quota_change":12,"requests":6,"requests_change":100,"failure_rate":1.3,"tokens":1000,"new_users":1,"active_users":2,
		"models":[{"name":"a","share":60},{"name":"b","share":20},{"name":"c","share":10},{"name":"d","share":6},{"name":"e","share":3}]}`,
		botData(t, botRequest("GET", path+date, "", GetBotReport)))
}
