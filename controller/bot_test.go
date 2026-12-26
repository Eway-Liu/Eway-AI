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
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

// These tests run on SQLite by default and on the engine TEST_SECURITY_DIALECT
// names when it is set, like the other account security tests.

const botTestQQ = "485200001"

func botRequest(method, path, qq string, handler gin.HandlerFunc) *httptest.ResponseRecorder {
	response := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(response)
	c.Request = httptest.NewRequest(method, path, nil)
	c.Request.Header.Set("X-QQ", qq)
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
	code, err := model.CreateQQBindCode(qq)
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

	code, err := model.CreateQQBindCode(botTestQQ)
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
	code, err = model.CreateQQBindCode(botTestQQ)
	require.NoError(t, err)
	assert.ErrorIs(t, model.BindQQForSession(secondIdentity, code), model.ErrExternalIdentityAlreadyClaimed)
	require.NoError(t, model.UnbindQQForSession(firstIdentity))
	require.NoError(t, model.BindQQForSession(secondIdentity, code))
	assertQQOwner(t, botTestQQ, second.Id)

	// An account must unbind before it takes another QQ.
	other, err := model.CreateQQBindCode("485200002")
	require.NoError(t, err)
	assert.ErrorIs(t, model.BindQQForSession(secondIdentity, other), model.ErrAccountBindingChanged)
	assertQQOwner(t, "485200002", 0)

	require.NoError(t, model.DB.Model(&model.AuthFlow{}).Where("payload = ?", "485200002").Update("expires_at", time.Now().Add(-time.Second)).Error)
	assert.ErrorIs(t, model.BindQQForSession(firstIdentity, other), model.ErrAuthFlowExpired)
}

func TestBotQQBindingConcurrentCodeHasOneWinner(t *testing.T) {
	first, firstIdentity := setupSecurityEnrollmentTest(t)
	second, secondIdentity := createBotTestUser(t, "second-user", nil)
	code, err := model.CreateQQBindCode(botTestQQ)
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
	code, err := model.CreateQQBindCode(botTestQQ)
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
	fresh, err := model.CreateQQBindCode(botTestQQ)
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
	code, err := model.CreateQQBindCode(botTestQQ)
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
