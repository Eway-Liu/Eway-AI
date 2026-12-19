package dto

import (
	"encoding/json"
	"net/http"

	"github.com/QuantumNous/new-api/relaykit/types"
)

// Upper bounds DeepSeek enforces per call. A TTS call reserves its exact
// billed characters; an ASR or OCR call reserves its maximum and settles on the
// duration or page count the response reports.
const (
	DeepSeekTTSMaxChars   = 10000
	DeepSeekASRMaxSeconds = 120
	DeepSeekOCRMaxPages   = 1000
)

// DeepSeekToolsRequest is a DeepSeek Search, Fetch, TTS, ASR or OCR API request
// (/v1/tools/*). The body names no model; Model holds the routing name.
// RawBody preserves the original body (JSON, or a multipart form for ASR and
// OCR) so it is forwarded with unknown fields intact. BillableQuantity is the
// quantity the call reserves, in the unit its price expression counts
// (characters, seconds or pages); it is zero for Search and Fetch.
type DeepSeekToolsRequest struct {
	Model            string          `json:"model,omitempty"`
	RawBody          json.RawMessage `json:"-"`
	BillableQuantity int             `json:"-"`
}

func (r *DeepSeekToolsRequest) GetTokenCountMeta() *types.TokenCountMeta {
	if r.BillableQuantity > 0 {
		return &types.TokenCountMeta{TokenType: types.TokenTypeTokenizer}
	}
	return &types.TokenCountMeta{
		CombineText: string(r.RawBody),
		TokenType:   types.TokenTypeTokenizer,
	}
}

func (r *DeepSeekToolsRequest) IsStream(_ *http.Request) bool {
	return false
}

func (r *DeepSeekToolsRequest) SetModelName(modelName string) {
	if modelName != "" {
		r.Model = modelName
	}
}
