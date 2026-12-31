package service

import (
	"context"
	"encoding/base64"
	"errors"
	"maps"
	"slices"
	"strings"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/pkg/billingexpr"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	hosttypes "github.com/QuantumNous/new-api/types"

	"github.com/gin-gonic/gin"
)

// attachQuotaSaturationToOther nests a quota saturation marker under
// other.admin_info.quota_saturation. Nesting under admin_info makes it
// admin-only for free, since model.formatUserLogs strips the whole admin_info
// object for non-admin viewers. Creates admin_info if absent. No-op when the
// clamp is nil (the common case: no saturation happened).
func attachQuotaSaturationToOther(other *model.LogOther, clamp *common.QuotaClamp) {
	if clamp == nil || other == nil {
		return
	}
	other.SetAdmin("quota_saturation", clamp.AuditMap())
}

// attachQuotaSaturation records the request's quota clamp (if any) onto the
// consume log's other.admin_info and emits a request-correlated backend audit
// line. Called right before RecordConsumeLog on the text/audio/wss paths.
func attachQuotaSaturation(ctx *gin.Context, relayInfo *relaycommon.RelayInfo, other *model.LogOther) {
	if relayInfo == nil {
		return
	}
	clamp := relayInfo.QuotaClamp
	if clamp == nil {
		return
	}
	attachQuotaSaturationToOther(other, clamp)
	logger.LogWarn(ctx, common.LogText("quota saturation on consume log: op=%s kind=%s original=%g clamped=%d user=%d model=%s",
		clamp.Op, clamp.Kind, clamp.Original, clamp.Clamped, relayInfo.UserId, relayInfo.GetBillingModelName()))
}

func appendRequestPath(ctx *gin.Context, relayInfo *relaycommon.RelayInfo, other *model.LogOther) {
	if other == nil {
		return
	}
	if ctx != nil && ctx.Request != nil && ctx.Request.URL != nil {
		if path := ctx.Request.URL.Path; path != "" {
			other.SetPublic("request_path", path)
			return
		}
	}
	if relayInfo != nil && relayInfo.RequestURLPath != "" {
		path := relayInfo.RequestURLPath
		if idx := strings.Index(path, "?"); idx != -1 {
			path = path[:idx]
		}
		other.SetPublic("request_path", path)
	}
}

// AppendRelayLogAdminInfo records relay routing and conversion diagnostics in
// the admin-only scope shared by successful and failed request logs.
func AppendRelayLogAdminInfo(ctx *gin.Context, relayInfo *relaycommon.RelayInfo, other *model.LogOther) {
	if ctx == nil || other == nil {
		return
	}
	other.SetAdmin("use_channel", ctx.GetStringSlice("use_channel"))
	if relayInfo != nil {
		if billingModel := relayInfo.GetBillingModelName(); billingModel != "" && billingModel != relayInfo.OriginModelName {
			other.SetAdmin("billing_model", billingModel)
		}
		if diagnostics := relayInfo.ConversionDiagnostics(); len(diagnostics) > 0 {
			other.SetAdmin("conversion_diagnostics", diagnostics)
		}
		if relayInfo.ConversionDiagnosticsTruncated() {
			other.SetAdmin("conversion_diagnostics_truncated", true)
		}
		if len(relayInfo.RequestPluginSteps) > 0 {
			other.SetAdmin("request_plugins", relayInfo.RequestPluginSteps)
		}
	}
	if common.GetContextKeyBool(ctx, constant.ContextKeyChannelIsMultiKey) {
		other.SetAdmin("is_multi_key", true)
		other.SetAdmin("multi_key_index", common.GetContextKeyInt(ctx, constant.ContextKeyChannelMultiKeyIndex))
	}
	if common.GetContextKeyBool(ctx, constant.ContextKeyLocalCountTokens) {
		other.SetAdmin("local_count_tokens", true)
	}

	AppendChannelAffinityAdminInfo(ctx, other)
	if events := RequestPolicy(ctx).Events(); len(events) > 0 {
		other.SetAdmin("request_policy", events)
	}
}

func GenerateTextOtherInfo(ctx *gin.Context, relayInfo *relaycommon.RelayInfo, modelRatio, groupRatio, completionRatio float64,
	cacheTokens int, cacheRatio float64, modelPrice float64, userGroupRatio float64) *model.LogOther {
	MarkRequestPolicySuccess(ctx, relayInfo.StreamStatus)
	other := model.NewLogOther()
	other.SetPublic("model_ratio", modelRatio)
	other.SetPublic("group_ratio", groupRatio)
	other.SetPublic("completion_ratio", completionRatio)
	other.SetPublic("cache_tokens", cacheTokens)
	other.SetPublic("cache_ratio", cacheRatio)
	other.SetPublic("model_price", modelPrice)
	other.SetPublic("user_group_ratio", userGroupRatio)
	other.SetPublic("frt", float64(relayInfo.FirstResponseTime.UnixMilli()-relayInfo.StartTime.UnixMilli()))
	if relayInfo.ReasoningEffort != "" {
		other.SetPublic("reasoning_effort", relayInfo.ReasoningEffort)
	}
	if relayInfo.IsModelMapped {
		other.SetPublic("is_model_mapped", true)
		other.SetPublic("upstream_model_name", relayInfo.UpstreamModelName)
	}

	isSystemPromptOverwritten := common.GetContextKeyBool(ctx, constant.ContextKeySystemPromptOverride)
	if isSystemPromptOverwritten {
		other.SetPublic("is_system_prompt_overwritten", true)
	}

	AppendRelayLogAdminInfo(ctx, relayInfo, other)
	AppendResponseModelLogInfo(relayInfo, other)
	appendRequestPath(ctx, relayInfo, other)
	appendRequestConversionChain(relayInfo, other)
	appendFinalRequestFormat(relayInfo, other)
	appendBillingInfo(relayInfo, other)
	appendParamOverrideInfo(relayInfo, other)
	appendRequestPluginRecord(relayInfo, other)
	if relayInfo.EmptyFailure && !relayInfo.IsStream {
		other.SetPublic("empty_failure", true)
	}
	appendStreamStatus(relayInfo, other)
	appendLogOutcome(ctx, relayInfo, nil, other)
	return other
}

func AppendResponseModelLogInfo(relayInfo *relaycommon.RelayInfo, other *model.LogOther) {
	if relayInfo == nil || relayInfo.ResponseModel == nil || other == nil {
		return
	}
	observation := relayInfo.ResponseModel
	if observation.ReturnedModel == observation.RequestedModel &&
		(observation.UpstreamModel == "" || observation.UpstreamModel == observation.RequestedModel) &&
		(relayInfo.ChannelMeta == nil || !relayInfo.IsModelMapped) {
		return
	}
	other.SetPublic("response_model", *observation)
}

func appendParamOverrideInfo(relayInfo *relaycommon.RelayInfo, other *model.LogOther) {
	if relayInfo == nil || other == nil || len(relayInfo.ParamOverrideAudit) == 0 {
		return
	}
	other.SetPublic("po", relayInfo.ParamOverrideAudit)
}

// appendRequestPluginRecord shows users what the request plugins changed in
// their request. A retry rewrites the attempt's entries in place, so the
// log keeps a copy.
func appendRequestPluginRecord(relayInfo *relaycommon.RelayInfo, other *model.LogOther) {
	if relayInfo == nil || other == nil || len(relayInfo.RequestPluginRecord) == 0 {
		return
	}
	other.SetPublic("request_plugins", relaycommon.CapRequestPluginRecord(slices.Clone(relayInfo.RequestPluginRecord)))
}

func appendStreamStatus(relayInfo *relaycommon.RelayInfo, other *model.LogOther) {
	stream := streamStatusInfo(relayInfo)
	if stream == nil || other == nil {
		return
	}
	if relayInfo.EmptyFailure || relayInfo.StreamStatus.EndedWithoutEvent() {
		other.SetPublic("empty_failure", true)
	}
	other.SetPublic("stream_status", stream)
}

// streamStatusInfo is what a usage log keeps of how a stream ended: the
// transport end, the protocol terminal with the upstream's own error code,
// type and status, and what the upstream sent instead of events. It is nil
// for a request without a stream.
func streamStatusInfo(relayInfo *relaycommon.RelayInfo) map[string]any {
	if relayInfo == nil || !relayInfo.IsStream || relayInfo.StreamStatus == nil {
		return nil
	}
	ss := relayInfo.StreamStatus
	snapshot := ss.OutcomeSnapshot()
	status := "ok"
	if verdict, _ := classifyLogOutcome(nil, relayInfo, nil); verdict == logOutcomeFailure {
		status = "error"
	}
	stream := map[string]any{
		"status":     status,
		"end_reason": string(snapshot.EndReason),
		"received":   relayInfo.ReceivedResponseCount,
	}
	if snapshot.ExpectsTerminal {
		stream["expects_terminal"] = true
	}
	if snapshot.Response != relaycommon.ResponseOutcomeUnknown {
		stream["response_status"] = string(snapshot.Response)
	}
	if snapshot.ErrorCode != "" {
		stream["response_error_code"] = snapshot.ErrorCode
	}
	if snapshot.ErrorType != "" {
		stream["response_error_type"] = snapshot.ErrorType
	}
	if snapshot.ErrorStatus != 0 {
		stream["response_error_status"] = snapshot.ErrorStatus
	}
	if snapshot.IncompleteReason != "" {
		stream["incomplete_reason"] = snapshot.IncompleteReason
	}
	if ss.EndedWithoutEvent() {
		stream["no_output"] = true
		if text := ss.NonEventText(); text != "" {
			stream["upstream_body"] = text
		}
	}
	if ss.EndError != nil {
		stream["end_error"] = common.PublicError(ss.EndError).Error()
	}
	if ss.ErrorCount > 0 {
		stream["error_count"] = ss.ErrorCount
		messages := make([]string, 0, len(ss.Errors))
		for _, e := range ss.Errors {
			messages = append(messages, common.PublicErrorText(e.Message))
		}
		stream["errors"] = messages
	}
	return stream
}

const (
	logOutcomeSuccess = "success"
	logOutcomeFailure = "failure"
)

// classifyLogOutcome is the one verdict a usage log row records. A request
// succeeds only when the upstream finished its output: a non-stream response
// without error, or a stream that carried events and ended on its protocol
// terminal. A response cut by its output token limit succeeds with that
// reason. Everything else fails, charged or not, with one reason.
func classifyLogOutcome(c *gin.Context, relayInfo *relaycommon.RelayInfo, apiErr *types.NewAPIError) (string, string) {
	var ss *relaycommon.StreamStatus
	if relayInfo != nil {
		ss = relayInfo.StreamStatus
	}
	if apiErr != nil {
		switch {
		case ss.EndedWithoutEvent() || apiErr.GetErrorCode() == types.ErrorCodeEmptyResponse:
			return logOutcomeFailure, "stream_no_output"
		case errors.Is(apiErr, context.Canceled) || ClientRequestContextError(c) != nil:
			return logOutcomeFailure, "client_cancelled"
		}
		return logOutcomeFailure, "request_error"
	}
	if ss == nil {
		return logOutcomeSuccess, ""
	}
	stream := ss.OutcomeSnapshot()
	switch {
	case ss.EndedWithoutEvent():
		return logOutcomeFailure, "stream_no_output"
	case stream.Response == relaycommon.ResponseOutcomeFailed:
		return logOutcomeFailure, "stream_upstream_error"
	case stream.EndReason == relaycommon.StreamEndReasonClientGone, stream.EndReason == relaycommon.StreamEndReasonPingFail:
		return logOutcomeFailure, "client_cancelled"
	case stream.EndReason == relaycommon.StreamEndReasonTimeout:
		return logOutcomeFailure, "stream_timeout"
	case stream.EndReason == relaycommon.StreamEndReasonScannerErr:
		return logOutcomeFailure, "stream_read_error"
	case stream.EndReason == relaycommon.StreamEndReasonPanic:
		return logOutcomeFailure, "gateway_panic"
	case stream.HasErrors:
		return logOutcomeFailure, "stream_error"
	case stream.Response == relaycommon.ResponseOutcomeCancelled:
		return logOutcomeFailure, "stream_cancelled"
	case stream.Response == relaycommon.ResponseOutcomeIncomplete:
		if stream.IncompleteReason == "max_tokens" || stream.IncompleteReason == "max_output_tokens" {
			return logOutcomeSuccess, stream.IncompleteReason
		}
		return logOutcomeFailure, "stream_incomplete"
	case stream.ExpectsTerminal && stream.Response == relaycommon.ResponseOutcomeUnknown && stream.EndReason != relaycommon.StreamEndReasonDone:
		return logOutcomeFailure, "stream_truncated"
	}
	return logOutcomeSuccess, ""
}

// appendLogOutcome records the verdict of the request with the facts of its
// error: the request's own error when it has one, otherwise the error the
// upstream reported inside the stream.
func appendLogOutcome(c *gin.Context, relayInfo *relaycommon.RelayInfo, apiErr *types.NewAPIError, other *model.LogOther) {
	if other == nil {
		return
	}
	status, reason := classifyLogOutcome(c, relayInfo, apiErr)
	outcome := map[string]any{"status": status}
	if reason != "" {
		outcome["reason"] = reason
	}
	if apiErr != nil {
		maps.Copy(outcome, relayErrorFacts(c, apiErr))
		if len(apiErr.Metadata) > 0 {
			other.SetAdmin("error_metadata", apiErr.Metadata)
		}
	} else if status == logOutcomeFailure {
		stream := relayInfo.StreamStatus.OutcomeSnapshot()
		if stream.ErrorCode != "" {
			outcome["error_code"] = stream.ErrorCode
		}
		if stream.ErrorType != "" {
			outcome["error_type"] = stream.ErrorType
		}
		if stream.ErrorStatus != 0 {
			outcome["status_code"] = stream.ErrorStatus
		}
		if errs := relayInfo.StreamStatus.Errors; len(errs) > 0 {
			outcome["message"] = common.PublicErrorText(errs[len(errs)-1].Message)
		}
	}
	other.SetPublic("outcome", outcome)
}

// relayErrorFacts is what a usage log keeps of one relay error: the
// gateway's code, type and status, the upstream's own error type and
// parameter, the masked message, and the root error a wrapper replaced.
func relayErrorFacts(c *gin.Context, apiErr *types.NewAPIError) map[string]any {
	upstreamURLs := common.UpstreamAddresses(c)
	facts := map[string]any{
		"error_code":  string(apiErr.GetErrorCode()),
		"error_type":  string(apiErr.GetErrorType()),
		"status_code": apiErr.StatusCode,
		"message":     apiErr.MaskSensitiveError(upstreamURLs...),
	}
	upstream := apiErr.ToOpenAIError(upstreamURLs...)
	if upstream.Type != "" && upstream.Type != string(apiErr.GetErrorType()) {
		facts["upstream_type"] = upstream.Type
	}
	if upstream.Param != "" {
		facts["error_param"] = upstream.Param
	}
	if root := apiErr.Root(); root != apiErr {
		facts["cause"] = map[string]any{
			"error_code":  string(root.GetErrorCode()),
			"error_type":  string(root.GetErrorType()),
			"status_code": root.StatusCode,
			"message":     root.MaskSensitiveError(upstreamURLs...),
		}
	}
	return facts
}

func appendBillingInfo(relayInfo *relaycommon.RelayInfo, other *model.LogOther) {
	if relayInfo == nil || other == nil {
		return
	}
	// billing_source: "wallet" or "subscription"
	if relayInfo.BillingSource != "" {
		other.SetPublic("billing_source", relayInfo.BillingSource)
	}
	if relayInfo.UserSetting.BillingPreference != "" {
		other.SetPublic("billing_preference", relayInfo.UserSetting.BillingPreference)
	}
	if relayInfo.BillingSource == "subscription" {
		if relayInfo.SubscriptionId != 0 {
			other.SetPublic("subscription_id", relayInfo.SubscriptionId)
		}
		if relayInfo.SubscriptionPreConsumed > 0 {
			other.SetPublic("subscription_pre_consumed", relayInfo.SubscriptionPreConsumed)
		}
		// post_delta: settlement delta applied after actual usage is known (can be negative for refund)
		if relayInfo.SubscriptionPostDelta != 0 {
			other.SetPublic("subscription_post_delta", relayInfo.SubscriptionPostDelta)
		}
		if relayInfo.SubscriptionPlanId != 0 {
			other.SetPublic("subscription_plan_id", relayInfo.SubscriptionPlanId)
		}
		if relayInfo.SubscriptionPlanTitle != "" {
			other.SetPublic("subscription_plan_title", relayInfo.SubscriptionPlanTitle)
		}
		// Compute "this request" subscription consumed + remaining
		consumed := relayInfo.SubscriptionPreConsumed + relayInfo.SubscriptionPostDelta
		usedFinal := relayInfo.SubscriptionAmountUsedAfterPreConsume + relayInfo.SubscriptionPostDelta
		if consumed < 0 {
			consumed = 0
		}
		if usedFinal < 0 {
			usedFinal = 0
		}
		if relayInfo.SubscriptionAmountTotal > 0 {
			remain := max(relayInfo.SubscriptionAmountTotal-usedFinal, 0)
			other.SetPublic("subscription_total", relayInfo.SubscriptionAmountTotal)
			other.SetPublic("subscription_used", usedFinal)
			other.SetPublic("subscription_remain", remain)
		}
		if consumed > 0 {
			other.SetPublic("subscription_consumed", consumed)
		}
		// Wallet quota is not deducted when billed from subscription.
		other.SetPublic("wallet_quota_deducted", 0)
	}
}

func appendRequestConversionChain(relayInfo *relaycommon.RelayInfo, other *model.LogOther) {
	if relayInfo == nil || other == nil {
		return
	}
	if len(relayInfo.RequestConversionChain) == 0 {
		return
	}
	chain := make([]string, 0, len(relayInfo.RequestConversionChain))
	for _, f := range relayInfo.RequestConversionChain {
		switch f {
		case types.RelayFormatOpenAI:
			chain = append(chain, "OpenAI Compatible")
		case types.RelayFormatClaude:
			chain = append(chain, "Claude Messages")
		case types.RelayFormatGemini:
			chain = append(chain, "Google Gemini")
		case types.RelayFormatOpenAIResponses:
			chain = append(chain, "OpenAI Responses")
		default:
			chain = append(chain, string(f))
		}
	}
	if len(chain) == 0 {
		return
	}
	other.SetPublic("request_conversion", chain)
}

func appendFinalRequestFormat(relayInfo *relaycommon.RelayInfo, other *model.LogOther) {
	if relayInfo == nil || other == nil {
		return
	}
	if relayInfo.GetFinalRequestRelayFormat() == types.RelayFormatClaude {
		// claude indicates the final upstream request format is Claude Messages.
		// Frontend log rendering uses this to keep the original Claude input display.
		other.SetPublic("claude", true)
	}
}

func GenerateWssOtherInfo(ctx *gin.Context, relayInfo *relaycommon.RelayInfo, usage *dto.RealtimeUsage, modelRatio, groupRatio, completionRatio, audioRatio, audioCompletionRatio, modelPrice, userGroupRatio float64) *model.LogOther {
	info := GenerateTextOtherInfo(ctx, relayInfo, modelRatio, groupRatio, completionRatio, 0, 0.0, modelPrice, userGroupRatio)
	info.SetPublic("ws", true)
	info.SetPublic("audio_input", usage.InputTokenDetails.AudioTokens)
	info.SetPublic("audio_output", usage.OutputTokenDetails.AudioTokens)
	info.SetPublic("text_input", usage.InputTokenDetails.TextTokens)
	info.SetPublic("text_output", usage.OutputTokenDetails.TextTokens)
	info.SetPublic("audio_ratio", audioRatio)
	info.SetPublic("audio_completion_ratio", audioCompletionRatio)
	return info
}

func GenerateAudioOtherInfo(ctx *gin.Context, relayInfo *relaycommon.RelayInfo, usage *dto.Usage, modelRatio, groupRatio, completionRatio, audioRatio, audioCompletionRatio, modelPrice, userGroupRatio float64) *model.LogOther {
	info := GenerateTextOtherInfo(ctx, relayInfo, modelRatio, groupRatio, completionRatio, 0, 0.0, modelPrice, userGroupRatio)
	info.SetPublic("audio", true)
	info.SetPublic("audio_input", usage.PromptTokensDetails.AudioTokens)
	info.SetPublic("audio_output", usage.CompletionTokenDetails.AudioTokens)
	info.SetPublic("text_input", usage.PromptTokensDetails.TextTokens)
	info.SetPublic("text_output", usage.CompletionTokenDetails.TextTokens)
	info.SetPublic("audio_ratio", audioRatio)
	info.SetPublic("audio_completion_ratio", audioCompletionRatio)
	return info
}

func GenerateClaudeOtherInfo(ctx *gin.Context, relayInfo *relaycommon.RelayInfo, modelRatio, groupRatio, completionRatio float64,
	cacheTokens int, cacheRatio float64,
	cacheCreationTokens int, cacheCreationRatio float64,
	cacheCreationTokens5m int, cacheCreationRatio5m float64,
	cacheCreationTokens1h int, cacheCreationRatio1h float64,
	modelPrice float64, userGroupRatio float64) *model.LogOther {
	info := GenerateTextOtherInfo(ctx, relayInfo, modelRatio, groupRatio, completionRatio, cacheTokens, cacheRatio, modelPrice, userGroupRatio)
	info.SetPublic("claude", true)
	info.SetPublic("cache_creation_tokens", cacheCreationTokens)
	info.SetPublic("cache_creation_ratio", cacheCreationRatio)
	if cacheCreationTokens5m != 0 {
		info.SetPublic("cache_creation_tokens_5m", cacheCreationTokens5m)
		info.SetPublic("cache_creation_ratio_5m", cacheCreationRatio5m)
	}
	if cacheCreationTokens1h != 0 {
		info.SetPublic("cache_creation_tokens_1h", cacheCreationTokens1h)
		info.SetPublic("cache_creation_ratio_1h", cacheCreationRatio1h)
	}
	return info
}

func GenerateMjOtherInfo(relayInfo *relaycommon.RelayInfo, priceData hosttypes.PriceData) *model.LogOther {
	other := model.NewLogOther()
	other.SetPublic("model_price", priceData.ModelPrice)
	other.SetPublic("group_ratio", priceData.GroupRatioInfo.GroupRatio)
	if priceData.GroupRatioInfo.HasSpecialRatio {
		other.SetPublic("user_group_ratio", priceData.GroupRatioInfo.GroupSpecialRatio)
	}
	appendRequestPath(nil, relayInfo, other)
	appendRequestPluginRecord(relayInfo, other)
	return other
}

// InjectTieredBillingInfo overlays tiered billing fields onto an existing
// module-specific other map. Call this after GenerateTextOtherInfo /
// GenerateClaudeOtherInfo / etc. when the request used tiered_expr billing.
func InjectTieredBillingInfo(other *model.LogOther, relayInfo *relaycommon.RelayInfo, result *billingexpr.TieredResult) {
	if relayInfo == nil || other == nil {
		return
	}
	snap := relayInfo.TieredBillingSnapshot
	if snap == nil {
		return
	}
	other.SetPublic("billing_mode", "tiered_expr")
	other.SetPublic("expr_b64", base64.StdEncoding.EncodeToString([]byte(snap.ExprString)))
	if result != nil {
		if tokens := result.BillingTokens; tokens != nil && result.BillingUnit == billingexpr.BillingUnitToken {
			other.SetPublic("image_cache_tokens", tokens.ImgCR)
			other.SetPublic("billing_tokens", map[string]float64{
				"p": tokens.P, "c": tokens.C, "len": tokens.Len,
				"cr": tokens.CR, "cc": tokens.CC, "cc1h": tokens.CC1h, "cc12h": tokens.CC12h,
				"img": tokens.Img, "img_cr": tokens.ImgCR, "img_o": tokens.ImgO,
				"ai": tokens.AI, "ao": tokens.AO,
			})
		}
		if result.ImageCount != nil {
			other.SetPublic("image_count", *result.ImageCount)
		}
		other.SetPublic("matched_tier", result.MatchedTier)
		if result.BillingUnit != "" {
			other.SetPublic("billing_unit", result.BillingUnit)
		}
		if result.FixedPrice != nil {
			other.SetPublic("fixed_price", *result.FixedPrice)
		}
		if len(result.RequestRules) > 0 {
			other.SetPublic("request_rules", result.RequestRules)
		}
	} else if snap.EstimatedBillingUnit != "" {
		if snap.EstimatedImageCount != nil {
			other.SetPublic("image_count", *snap.EstimatedImageCount)
		}
		other.SetPublic("matched_tier", snap.EstimatedTier)
		other.SetPublic("billing_unit", snap.EstimatedBillingUnit)
		if snap.EstimatedFixedPrice != nil {
			other.SetPublic("fixed_price", *snap.EstimatedFixedPrice)
		}
	}
}
