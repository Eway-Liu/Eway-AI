package service

import (
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/operation_setting"

	"github.com/bytedance/gopkg/util/gopool"
	"github.com/gin-gonic/gin"
)

// ClientRequestContextError reports cancellation or expiry of the incoming
// request, independently of errors or timeouts from the upstream transport.
func ClientRequestContextError(c *gin.Context) error {
	if c == nil || c.Request == nil {
		return nil
	}
	return c.Request.Context().Err()
}

// DecideRelayRetry is the single retry decision for relay attempts. The reason
// is recorded in the request policy decision events of the log details.
func DecideRelayRetry(c *gin.Context, err *types.NewAPIError, retryTimes int) PolicyDecision {
	if err == nil {
		return PolicyDecision{Action: "stop", Reason: "request_completed", Source: "system"}
	}
	if ClientRequestContextError(c) != nil {
		return PolicyDecision{Action: "stop", Reason: "non_retryable_error", Source: "local"}
	}
	if ShouldSkipRetryAfterChannelAffinityFailure(c) {
		source := RequestPolicy(c).SessionModeSource
		if source == "" {
			source = "session_rule"
		}
		return PolicyDecision{Action: "stop", Reason: "strict_session", Source: source}
	}
	if GetChannelConstraints(c).SuppressesRetry() {
		return PolicyDecision{Action: "stop", Reason: "pinned_channel", Source: "channel_constraint"}
	}
	if types.IsChannelError(err) {
		return PolicyDecision{Action: "retry", Reason: "channel_error", Source: "system"}
	}
	if types.IsSkipRetryError(err) {
		return PolicyDecision{Action: "stop", Reason: "non_retryable_error", Source: "system"}
	}
	if retryTimes <= 0 {
		return PolicyDecision{Action: "stop", Reason: "attempt_budget_exhausted", Source: "global"}
	}
	code := err.StatusCode
	if code >= 200 && code < 300 {
		return PolicyDecision{Action: "stop", Reason: "system_retry_exclusion", Source: "system"}
	}
	if code < 100 || code > 599 {
		return PolicyDecision{Action: "retry", Reason: "unrecognized_status", Source: "system"}
	}
	if operation_setting.IsAlwaysSkipRetryCode(err.GetErrorCode()) || operation_setting.IsAlwaysSkipRetryStatusCode(code) {
		return PolicyDecision{Action: "stop", Reason: "system_retry_exclusion", Source: "system"}
	}
	if operation_setting.ShouldRetryByStatusCode(code) {
		return PolicyDecision{Action: "retry", Reason: "retry_status_matched", Source: "global"}
	}
	return PolicyDecision{Action: "stop", Reason: "status_not_retryable", Source: "global"}
}

func ShouldRetryRelayError(c *gin.Context, openaiErr *types.NewAPIError, retryTimes int) bool {
	return DecideRelayRetry(c, openaiErr, retryTimes).Action == "retry"
}

func ProcessChannelError(c *gin.Context, channelError types.ChannelError, err *types.NewAPIError, relayInfo *relaycommon.RelayInfo) {
	if err == nil {
		return
	}
	upstreamURLs := common.UpstreamAddresses(c)
	logger.LogError(c, common.LogText("channel error (channel #%d, status code: %d): %s", channelError.ChannelId, err.StatusCode, common.LocalLogPreview(err.MaskSensitiveErrorWithStatusCode(upstreamURLs...))))
	if ClientRequestContextError(c) == nil && ShouldDisableChannel(err) && channelError.AutoBan {
		reason := err.MaskSensitiveErrorWithStatusCode(upstreamURLs...)
		skipEmail := c != nil && c.Request != nil && c.Request.Context().Value(constant.ContextKeySkipChannelStatusEmail) == true
		gopool.Go(func() {
			disableChannel(channelError, reason, !skipEmail)
		})
	}

	RecordRelayAttemptError(c, channelError.ChannelId, err, relayInfo)
}

// RecordRelayAttemptError keeps the facts of one failed attempt for the
// request's usage log row, which shows the admin every attempt, including
// those a retry recovered from.
func RecordRelayAttemptError(c *gin.Context, channelId int, err *types.NewAPIError, relayInfo *relaycommon.RelayInfo) {
	if c == nil || err == nil || !types.IsRecordErrorLog(err) {
		return
	}
	facts := relayErrorFacts(c, err)
	facts["channel_id"] = channelId
	_, facts["reason"] = classifyLogOutcome(c, relayInfo, err)
	if relayInfo != nil {
		facts["retry_index"] = relayInfo.RetryIndex
	}
	if stream := streamStatusInfo(relayInfo); stream != nil {
		facts["stream_status"] = stream
	}
	if len(err.Metadata) > 0 {
		facts["metadata"] = err.Metadata
	}
	attempts, _ := common.GetContextKeyType[[]map[string]any](c, constant.ContextKeyRelayAttemptErrors)
	common.SetContextKey(c, constant.ContextKeyRelayAttemptErrors, append(attempts, facts))
}

// RecordRelayErrorLog writes the usage log row of a request that failed
// without settling: a consume row with no quota, its failure outcome and
// every fact of the error. It writes nothing when the request already has
// its row, so each path that ends a request in failure may call it.
// channelId is 0 for a request that reached no channel.
func RecordRelayErrorLog(c *gin.Context, channelId int, err *types.NewAPIError, relayInfo *relaycommon.RelayInfo) {
	if c == nil || err == nil || !types.IsRecordErrorLog(err) || common.GetContextKeyBool(c, constant.ContextKeyUsageLogged) {
		return
	}
	other := model.NewLogOther()
	if c.Request != nil && c.Request.URL != nil {
		other.SetPublic("request_path", c.Request.URL.Path)
	}
	AppendRelayLogAdminInfo(c, relayInfo, other)
	appendRequestPluginRecord(relayInfo, other)
	AppendResponseModelLogInfo(relayInfo, other)
	AppendTaskPluginContextAuditInfo(c, other)
	appendStreamStatus(relayInfo, other)
	appendLogOutcome(c, relayInfo, err, other)
	startTime := common.GetContextKeyTime(c, constant.ContextKeyRequestStartTime)
	if startTime.IsZero() {
		startTime = time.Now()
	}
	model.RecordUsageLog(c, c.GetInt("id"), model.RecordConsumeLogParams{
		ChannelId: channelId,
		ModelName: c.GetString("original_model"),
		TokenName: c.GetString("token_name"),
		Content: []*common.Message{common.NewMessage("Request failed: {{error}}", map[string]any{
			"error": err.MaskSensitiveErrorWithStatusCode(common.UpstreamAddresses(c)...),
		})},
		TokenId:        c.GetInt("token_id"),
		UseTimeSeconds: int(time.Since(startTime).Seconds()),
		IsStream:       common.GetContextKeyBool(c, constant.ContextKeyIsStream),
		Group:          c.GetString("group"),
		Other:          other,
	})
}
