package controller

import (
	"cmp"
	"errors"
	"maps"
	"math"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/i18n"
	"github.com/QuantumNous/new-api/middleware"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/service"
	"github.com/QuantumNous/new-api/setting/operation_setting"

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
		writeAccountStatusError(c, http.StatusBadRequest, "Invalid parameters")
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
	code, err := model.CreateQQBindCode(c.GetInt("id"), qq)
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
	user := botRequestUser(c)
	if user == nil {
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

// botTimeZone is the time zone of every period the bot reports. China has no
// daylight saving time, so a fixed offset needs no time zone data.
var botTimeZone = time.FixedZone("UTC+8", 8*60*60)

// botUsagePeriod returns the [start, end) of a named period; weeks start on
// Monday.
func botUsagePeriod(period string, now time.Time) (start, end time.Time, ok bool) {
	now = now.In(botTimeZone)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, botTimeZone)
	tomorrow := today.AddDate(0, 0, 1)
	switch period {
	case "today":
		return today, tomorrow, true
	case "yesterday":
		return today.AddDate(0, 0, -1), today, true
	case "week":
		return today.AddDate(0, 0, -(int(today.Weekday())+6)%7), tomorrow, true
	case "month":
		return today.AddDate(0, 0, 1-today.Day()), tomorrow, true
	}
	return time.Time{}, time.Time{}, false
}

// botMoney formats a quota for a chat message: two decimals in the site's
// display currency.
func botMoney(quota int64) string {
	if !operation_setting.IsCurrencyDisplay() {
		return strconv.FormatInt(quota, 10)
	}
	amount := float64(quota) / common.QuotaPerUnit * operation_setting.GetUsdToCurrencyRate(operation_setting.USDExchangeRate)
	text := operation_setting.GetCurrencySymbol() + strconv.FormatFloat(math.Abs(amount), 'f', 2, 64)
	if amount <= -0.005 {
		return "-" + text
	}
	return text
}

// botPercent is part as a percentage of total with one decimal.
func botPercent(part, total int64) float64 {
	return math.Round(float64(part)/float64(total)*1000) / 10
}

var botModelFamilies = []struct{ prefix, name string }{
	{"gpt", "GPT"}, {"chatgpt", "GPT"}, {"codex", "GPT"}, {"o1", "GPT"}, {"o3", "GPT"}, {"o4", "GPT"},
	{"claude", "Claude"}, {"gemini", "Gemini"}, {"deepseek", "DeepSeek"}, {"grok", "Grok"}, {"qwen", "Qwen"},
	{"glm", "GLM"}, {"kimi", "Kimi"}, {"minimax", "MiniMax"}, {"doubao", "Doubao"},
}

func botModelFamily(model string) string {
	name := strings.ToLower(model[strings.LastIndex(model, "/")+1:])
	for _, family := range botModelFamilies {
		if strings.HasPrefix(name, family.prefix) {
			return family.name
		}
	}
	return "其他"
}

// botRequestUser loads the account bound to the request's QQ. It answers the
// request itself and returns nil when there is none.
func botRequestUser(c *gin.Context) *model.User {
	qq, ok := botRequestQQ(c)
	if !ok {
		return nil
	}
	user, err := model.GetUserByQQ(qq)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		common.ApiSuccess(c, gin.H{"bound": false})
		return nil
	}
	if err != nil {
		common.ApiError(c, err)
		return nil
	}
	return user
}

func GetBotAccount(c *gin.Context) {
	user := botRequestUser(c)
	if user == nil {
		return
	}
	now := time.Now()
	month, end, _ := botUsagePeriod("month", now)
	today, _, _ := botUsagePeriod("today", now)
	usage, err := model.GetQuotaDataByUserId(user.Id, month.Unix(), end.Unix())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	tokens, err := model.CountUsableTokens(user.Id)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var spentToday, spentMonth int64
	for _, hour := range usage {
		spentMonth += int64(hour.Quota)
		if hour.CreatedAt >= today.Unix() {
			spentToday += int64(hour.Quota)
		}
	}
	common.ApiSuccess(c, gin.H{
		"bound": true, "username": user.Username, "user_id": user.Id, "balance": botMoney(int64(user.Quota)),
		"today": botMoney(spentToday), "month": botMoney(spentMonth), "active_tokens": tokens,
	})
}

func GetBotUsage(c *gin.Context) {
	start, end, ok := botUsagePeriod(c.Query("period"), time.Now())
	if !ok {
		writeAccountStatusError(c, http.StatusBadRequest, "Invalid parameters")
		return
	}
	user := botRequestUser(c)
	if user == nil {
		return
	}
	usage, err := model.GetQuotaDataByUserId(user.Id, start.Unix(), end.Unix())
	if err != nil {
		common.ApiError(c, err)
		return
	}
	var requests, input, output, cacheRead, quota int64
	byFamily := map[string]int64{}
	for _, hour := range usage {
		requests += int64(hour.Count)
		input += int64(hour.PromptTokens)
		output += int64(hour.CompletionTokens)
		cacheRead += hour.CacheReadTokens
		quota += int64(hour.Quota)
		byFamily[botModelFamily(hour.ModelName)] += int64(hour.Quota)
	}
	names := slices.Collect(maps.Keys(byFamily))
	slices.SortFunc(names, func(a, b string) int {
		return cmp.Or(cmp.Compare(byFamily[b], byFamily[a]), cmp.Compare(a, b))
	})
	families := make([]gin.H, 0, len(names))
	for _, name := range names {
		if byFamily[name] > 0 {
			families = append(families, gin.H{"name": name, "quota": botMoney(byFamily[name]), "share": botPercent(byFamily[name], quota)})
		}
	}
	common.ApiSuccess(c, gin.H{
		"bound": true, "requests": requests, "input_tokens": input, "output_tokens": output,
		"cache_read_tokens": cacheRead, "quota": botMoney(quota), "families": families,
	})
}

func GetBotLowBalance(c *gin.Context) {
	low, err := model.GetLowBalanceQQUsers()
	if err != nil {
		common.ApiError(c, err)
		return
	}
	users := make([]gin.H, 0, len(low))
	for _, user := range low {
		users = append(users, gin.H{"qq": user.QQ, "balance": botMoney(int64(user.Quota)), "threshold": botMoney(int64(user.Threshold))})
	}
	common.ApiSuccess(c, gin.H{"users": users})
}

func GetBotGroupErrors(c *gin.Context) {
	group := c.Query("group")
	minutes, err := strconv.Atoi(c.Query("minutes"))
	if err != nil || group == "" || minutes < 1 || minutes > 180 {
		writeAccountStatusError(c, http.StatusBadRequest, "Invalid parameters")
		return
	}
	now := time.Now().Unix()
	channels, statusCodes, err := model.GetGroupErrors(group, now-int64(minutes)*60, now+1)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"channels": channels, "status_codes": statusCodes})
}

// NotifyBotOffline tells the owner of the bot's token that its QQ account was
// signed out: the bot can then reach nobody itself.
func NotifyBotOffline(c *gin.Context) {
	owner, err := model.GetUserById(c.GetInt("id"), false)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	setting := owner.GetSetting()
	notice := dto.NewNotify(dto.NotifyTypeBotOffline,
		i18n.Translate(setting.Language, i18n.MsgBotOfflineSubject), i18n.Translate(setting.Language, i18n.MsgBotOfflineContent), nil)
	if err := service.NotifyUser(owner.Id, owner.Email, setting, notice); err != nil {
		common.ApiError(c, err)
		return
	}
	common.ApiSuccess(c, gin.H{"notified": true})
}

// GetBotReport sums up one finished day of the site.
func GetBotReport(c *gin.Context) {
	day, err := time.ParseInLocation(time.DateOnly, c.Query("date"), botTimeZone)
	today, _, _ := botUsagePeriod("today", time.Now())
	if err != nil || !day.Before(today) {
		writeAccountStatusError(c, http.StatusBadRequest, "Invalid parameters")
		return
	}
	start, end := day.Unix(), day.AddDate(0, 0, 1).Unix()
	topUps, err := model.GetTopUpTotals(start, end)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	for i := range topUps {
		topUps[i].Money = math.Round(topUps[i].Money*100) / 100
	}
	usage, err := model.GetModelUsage(start, end)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	previousUsage, err := model.GetModelUsage(day.AddDate(0, 0, -1).Unix(), start)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	activeUsers, err := model.CountPayingUsers(start, end)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	newUsers, err := model.CountNewUsers(start, end)
	if err != nil {
		common.ApiError(c, err)
		return
	}
	metrics, err := model.GetPerfMetricsSummaryAll(start, end-1, nil)
	if err != nil {
		common.ApiError(c, err)
		return
	}

	var total, previous model.ModelUsage
	for _, row := range usage {
		total.Requests += row.Requests
		total.Quota += row.Quota
		total.Tokens += row.Tokens
	}
	for _, row := range previousUsage {
		previous.Requests += row.Requests
		previous.Quota += row.Quota
	}
	models := make([]gin.H, 0, 5)
	for _, row := range usage[:min(len(usage), 5)] {
		if row.Tokens > 0 {
			models = append(models, gin.H{"name": row.ModelName, "share": botPercent(row.Tokens, total.Tokens)})
		}
	}
	// A ratio without a base stays null.
	var quotaChange, requestsChange, failureRate *float64
	if previous.Quota > 0 {
		quotaChange = common.GetPointer(botPercent(total.Quota-previous.Quota, previous.Quota))
	}
	if previous.Requests > 0 {
		requestsChange = common.GetPointer(botPercent(total.Requests-previous.Requests, previous.Requests))
	}
	var attempts, succeeded int64
	for _, row := range metrics {
		attempts += row.RequestCount
		succeeded += row.SuccessCount
	}
	if attempts > 0 {
		failureRate = common.GetPointer(botPercent(attempts-succeeded, attempts))
	}
	common.ApiSuccess(c, gin.H{
		"date": c.Query("date"), "topups": topUps,
		"quota": botMoney(total.Quota), "quota_change": quotaChange,
		"requests": total.Requests, "requests_change": requestsChange, "failure_rate": failureRate,
		"tokens": total.Tokens, "new_users": newUsers, "active_users": activeUsers, "models": models,
	})
}
