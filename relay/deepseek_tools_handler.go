package relay

import (
	"bytes"
	"errors"
	"fmt"
	"io"
	"net/http"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/logger"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	relayconstant "github.com/QuantumNous/new-api/relay/constant"
	"github.com/QuantumNous/new-api/relay/helper"
	"github.com/QuantumNous/new-api/relay/requestplugin"
	"github.com/QuantumNous/new-api/relaykit/dto"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/service"

	"github.com/MoeForge/moego/ojson"
	"github.com/gin-gonic/gin"
)

// DeepSeekToolsHelper relays the DeepSeek Search, Fetch, TTS, ASR and OCR APIs
// like /v1/alpha/search: the raw body is forwarded and the response is returned
// unchanged. Search and Fetch bill the routing name's request price with no
// tokens; TTS, ASR and OCR bill characters, seconds and pages as prompt tokens.
func DeepSeekToolsHelper(c *gin.Context, info *relaycommon.RelayInfo) (newAPIError *types.NewAPIError) {
	info.InitChannelMeta(c)

	switch info.ChannelType {
	case constant.ChannelTypeDeepSeek,
		constant.ChannelTypeNewAPI,
		constant.ChannelTypeSub2API,
		constant.ChannelTypeAdvancedCustom:
	default:
		// Provider plugin channels serve the paths of their relay routes.
		if info.ApiType != constant.APITypeProviderPlugin {
			// Allow retry onto another channel that may support this endpoint.
			return types.NewError(
				fmt.Errorf("channel does not support %s", c.Request.URL.Path),
				types.ErrorCodeInvalidRequest,
			)
		}
	}

	request, ok := info.Request.(*dto.DeepSeekToolsRequest)
	if !ok {
		return types.NewErrorWithStatusCode(
			fmt.Errorf("invalid request type, expected *dto.DeepSeekToolsRequest, got %T", info.Request),
			types.ErrorCodeInvalidRequest,
			http.StatusBadRequest,
			types.ErrOptionWithSkipRetry(),
		)
	}

	err := helper.ModelMappedHelper(c, info, request)
	if err != nil {
		return types.NewError(err, types.ErrorCodeChannelModelMappedError, types.ErrOptionWithSkipRetry())
	}

	// ASR and OCR bodies are multipart forms: they go upstream as received,
	// outside the JSON hooks and parameter overrides.
	isForm := info.RelayMode == relayconstant.RelayModeToolsASR || info.RelayMode == relayconstant.RelayModeToolsOCR
	jsonData := []byte(request.RawBody)
	if !isForm {
		jsonData, err = buildAlphaSearchRequestBody(request.RawBody, info.OriginModelName, info.UpstreamModelName)
		if err != nil {
			return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
		}

		if jsonData, newAPIError = requestplugin.Outbound(c, info, jsonData); newAPIError != nil {
			return newAPIError
		}
		if len(info.ParamOverride) > 0 {
			jsonData, err = relaycommon.ApplyParamOverrideWithRelayInfo(jsonData, info)
			if err != nil {
				return newAPIErrorFromParamOverride(err)
			}
		}
		if newAPIError = requestplugin.Egress(c, info, jsonData); newAPIError != nil {
			return newAPIError
		}
	}

	if !isForm {
		logger.LogDebug(c, "requestBody: %s", jsonData)
	}
	body, closer, err := relaycommon.NewOutboundJSONBody(jsonData)
	if err != nil {
		return types.NewError(err, types.ErrorCodeConvertRequestFailed, types.ErrOptionWithSkipRetry())
	}
	defer closer.Close()

	adaptor := GetAdaptor(info.ApiType)
	if adaptor == nil {
		return types.NewError(fmt.Errorf("invalid api type: %d", info.ApiType), types.ErrorCodeInvalidApiType, types.ErrOptionWithSkipRetry())
	}
	adaptor.Init(info)

	resp, err := adaptor.DoRequest(c, info, body)
	if err != nil {
		return types.NewOpenAIError(err, types.ErrorCodeDoRequestFailed, http.StatusInternalServerError)
	}

	statusCodeMappingStr := c.GetString("status_code_mapping")
	httpResp, ok := resp.(*http.Response)
	if !ok || httpResp == nil {
		return types.NewOpenAIError(errors.New("invalid http response"), types.ErrorCodeDoRequestFailed, http.StatusInternalServerError)
	}
	defer httpResp.Body.Close()

	if httpResp.StatusCode < 200 || httpResp.StatusCode >= 300 {
		newAPIError = service.RelayErrorHandler(c.Request.Context(), httpResp, false)
		service.ResetStatusCode(newAPIError, statusCodeMappingStr)
		return newAPIError
	}

	if request.BillableQuantity > 0 {
		relayDeepSeekMediaResponse(c, info, httpResp, request.BillableQuantity)
		return nil
	}

	responseBody, err := io.ReadAll(httpResp.Body)
	if err != nil {
		return types.NewOpenAIError(err, types.ErrorCodeReadResponseBodyFailed, http.StatusInternalServerError, types.ErrOptionWithSkipRetry())
	}
	service.IOCopyBytesGracefully(c, httpResp, responseBody)

	// DeepSeek bills a successful request only when it returns something: a
	// non-empty results array for Search, page content for Fetch. A billable
	// call settles at the routing name's request price; any other response
	// releases the reservation.
	var billable bool
	switch info.RelayMode {
	case relayconstant.RelayModeToolsFetch:
		billable = ojson.GetBytes(responseBody, "content").String() != ""
	default:
		results := ojson.GetBytes(responseBody, "results")
		billable = results.IsArray() && len(results.Array()) > 0
	}
	if !billable {
		if info.Billing != nil {
			info.Billing.Refund(c)
		}
		return nil
	}

	service.PostTextConsumeQuota(c, info, &dto.Usage{}, nil)
	return nil
}

// relayDeepSeekMediaResponse streams a TTS, ASR or OCR response to the client
// as it arrives (OCR sends blank lines while it works) and settles on the
// quantity DeepSeek bills: the reserved characters for TTS once the audio was
// delivered, the response's duration_ms rounded up to whole seconds for ASR,
// and its page_count for OCR. A response with no such quantity, an error body
// after a 200, or a broken copy releases the reservation.
func relayDeepSeekMediaResponse(c *gin.Context, info *relaycommon.RelayInfo, resp *http.Response, reserved int) {
	for k, v := range resp.Header {
		if service.ShouldCopyUpstreamHeader(c, k, v) {
			c.Writer.Header().Set(k, v[0])
		}
	}
	c.Writer.WriteHeader(resp.StatusCode)

	var captured bytes.Buffer
	capture := info.RelayMode != relayconstant.RelayModeToolsTTS
	written := 0
	buf := make([]byte, 32<<10)
	var copyErr error
	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			if _, copyErr = c.Writer.Write(buf[:n]); copyErr != nil {
				break
			}
			c.Writer.Flush()
			written += n
			if capture {
				captured.Write(buf[:n])
			}
		}
		if readErr != nil {
			if readErr != io.EOF {
				copyErr = readErr
			}
			break
		}
	}

	units := 0
	if copyErr == nil {
		body := bytes.TrimSpace(captured.Bytes())
		switch info.RelayMode {
		case relayconstant.RelayModeToolsTTS:
			if written > 0 {
				units = reserved
			}
		case relayconstant.RelayModeToolsASR:
			// Billed to the second; a fraction of a second counts as one.
			if ms := ojson.GetBytes(body, "duration_ms").Int(); ms > 0 && !ojson.GetBytes(body, "error").Exists() {
				units = int(min((ms+999)/1000, dto.DeepSeekASRMaxSeconds))
				if ms > dto.DeepSeekASRMaxSeconds*1000 {
					common.SysError(fmt.Sprintf("deepseek asr duration_ms %d exceeds the %d second limit, billed at the limit", ms, dto.DeepSeekASRMaxSeconds))
				}
			}
		case relayconstant.RelayModeToolsOCR:
			if pages := ojson.GetBytes(body, "page_count").Int(); pages > 0 && !ojson.GetBytes(body, "error").Exists() {
				units = int(min(pages, dto.DeepSeekOCRMaxPages))
				if pages > dto.DeepSeekOCRMaxPages {
					common.SysError(fmt.Sprintf("deepseek ocr page_count %d exceeds the %d page limit, billed at the limit", pages, dto.DeepSeekOCRMaxPages))
				}
			}
		}
	}
	if units == 0 {
		if info.Billing != nil {
			info.Billing.Refund(c)
		}
		return
	}
	service.PostTextConsumeQuota(c, info, &dto.Usage{PromptTokens: units, TotalTokens: units}, nil)
}
