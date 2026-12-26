package controller

import (
	"errors"
	"net/http"
	"regexp"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/service"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

var qqPattern = regexp.MustCompile(`^[1-9]\d{4,11}$`)

// RequireBotAccessToken keeps administrators' browser sessions out of the bot
// endpoints, which answer for whichever QQ the caller names.
func RequireBotAccessToken(c *gin.Context) {
	if !c.GetBool("use_access_token") {
		common.ApiErrorStatus(c, http.StatusForbidden, common.NewMessage("Unauthorized, insufficient privileges"))
		c.Abort()
	}
}

// botRequestQQ reads the QQ a bot request is about. It travels in a header so
// that it stays out of URLs and access logs.
func botRequestQQ(c *gin.Context) (string, bool) {
	qq := c.GetHeader("X-QQ")
	if !qqPattern.MatchString(qq) {
		common.ApiErrorStatus(c, http.StatusBadRequest, common.NewMessage("Invalid parameters"))
		return "", false
	}
	return qq, true
}

func maskUsername(username string) string {
	runes := []rune(username)
	if len(runes) < 5 {
		return string(runes[:min(len(runes), 1)]) + "***"
	}
	return string(runes[:2]) + "***" + string(runes[len(runes)-2:])
}

// CreateQQBindCode issues a binding code to the bot, or names the account the
// QQ is already bound to.
func CreateQQBindCode(c *gin.Context) {
	qq, ok := botRequestQQ(c)
	if !ok {
		return
	}
	user, err := model.GetUserByQQ(qq)
	if err == nil {
		common.ApiSuccess(c, gin.H{"bound": true, "username": maskUsername(user.Username)})
		return
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		common.ApiError(c, err)
		return
	}
	code, err := model.CreateQQBindCode(qq)
	if errors.Is(err, model.ErrQQBindCodeLimit) {
		common.ApiErrorStatus(c, http.StatusTooManyRequests, common.NewMessage("Too many requests"), gin.H{"code": "QQ_BIND_CODE_LIMIT"})
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"bound": false, "code": code})
}

func UnbindQQByBot(c *gin.Context) {
	qq, ok := botRequestQQ(c)
	if !ok {
		return
	}
	user, err := model.GetUserByQQ(qq)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		common.ApiSuccess(c, gin.H{"bound": false})
		return
	}
	if err != nil {
		common.ApiError(c, err)
		return
	}
	succeeded, notificationFailed := false, false
	defer func() {
		// The owner can read this record, so it leaves out the request itself:
		// the bot's address and token stay in the administrator's audit log.
		params := map[string]any{"provider": model.ExternalIdentityProviderQQ, "source": "bot", "success": succeeded, "notification_failed": notificationFailed}
		model.RecordOperationAuditLog(user.Id, c.GetInt("role"), auditContentEN("user.binding_unbind", params), "", "user.binding_unbind", params, nil,
			&model.AuditRequestInfo{Method: c.Request.Method, Route: c.FullPath(), Path: c.FullPath(), Status: c.Writer.Status(), Success: succeeded})
	}()
	if err := user.ClearBinding(model.ExternalIdentityProviderQQ); err != nil {
		common.ApiError(c, err)
		return
	}
	succeeded = true
	notificationFailed = service.NotifyAccountSecurityChange(service.AccountMailLanguage(c, user.Id), user.Email, i18n.MsgMailEventQQUnlinked) != nil
	common.ApiSuccess(c, gin.H{"bound": true})
}

func BindQQ(c *gin.Context) {
	identity, ok := middleware.GetStepUpIdentity(c)
	if !ok {
		writeSecurityOperationError(c, service.ErrAuthTokenInvalid)
		return
	}
	succeeded, notificationFailed := false, false
	defer func() {
		recordUserSecurityAudit(c, identity.UserID, "user.binding_bind", map[string]any{"provider": model.ExternalIdentityProviderQQ, "success": succeeded, "notification_failed": notificationFailed})
	}()
	var request struct {
		Code string `json:"code"`
	}
	if err := common.DecodeJson(c.Request.Body, &request); err != nil {
		common.ApiErrorT(c, "Invalid request")
		return
	}
	code := strings.TrimSpace(request.Code)
	context, err := common.Marshal(service.AccountBindingContext{Provider: model.ExternalIdentityProviderQQ, Code: code})
	if err != nil {
		writeSecurityOperationError(c, err)
		return
	}
	if middleware.RequireSecurityProof(c, service.VerificationOperation{Scope: service.VerificationScopeAccountBind, Context: context}) == nil {
		return
	}
	err = model.BindQQForSession(identity, code)
	var message, errorCode string
	switch {
	case errors.Is(err, model.ErrAuthFlowInvalid), errors.Is(err, model.ErrAuthFlowExpired), errors.Is(err, model.ErrAuthFlowConsumed):
		message, errorCode = "The code is incorrect or has expired. Get a new one in QQ.", "QQ_BIND_CODE_INVALID"
	case errors.Is(err, model.ErrExternalIdentityAlreadyClaimed):
		message, errorCode = "This QQ is already bound to another account.", "ACCOUNT_ALREADY_BOUND"
	case err != nil:
		writeSecurityOperationError(c, err)
		return
	}
	if message != "" {
		c.Set("security_error_code", errorCode)
		common.ApiErrorStatus(c, http.StatusOK, common.NewMessage(message), gin.H{"code": errorCode})
		return
	}
	succeeded = true
	user, err := model.GetUserById(identity.UserID, false)
	if err != nil {
		writeSecurityOperationError(c, err)
		return
	}
	notificationFailed = service.NotifyAccountSecurityChange(service.AccountMailLanguage(c, user.Id), user.Email, i18n.MsgMailEventQQLinked) != nil
	common.ApiSuccess(c, gin.H{"notification_warning": notificationFailed})
}

func UnbindQQ(c *gin.Context) {
	identity, ok := middleware.GetStepUpIdentity(c)
	if !ok {
		writeSecurityOperationError(c, service.ErrAuthTokenInvalid)
		return
	}
	succeeded, notificationFailed := false, false
	defer func() {
		recordUserSecurityAudit(c, identity.UserID, "user.binding_unbind", map[string]any{"provider": model.ExternalIdentityProviderQQ, "success": succeeded, "notification_failed": notificationFailed})
	}()
	context, err := common.Marshal(service.AccountUnbindingContext{Provider: model.ExternalIdentityProviderQQ})
	if err != nil {
		writeSecurityOperationError(c, err)
		return
	}
	if middleware.RequireSecurityProof(c, service.VerificationOperation{Scope: service.VerificationScopeAccountUnbind, Context: context}) == nil {
		return
	}
	if err := model.UnbindQQForSession(identity); err != nil {
		writeSecurityOperationError(c, err)
		return
	}
	succeeded = true
	user, err := model.GetUserById(identity.UserID, false)
	if err != nil {
		writeSecurityOperationError(c, err)
		return
	}
	notificationFailed = service.NotifyAccountSecurityChange(service.AccountMailLanguage(c, user.Id), user.Email, i18n.MsgMailEventQQUnlinked) != nil
	common.ApiSuccess(c, gin.H{"notification_warning": notificationFailed})
}
