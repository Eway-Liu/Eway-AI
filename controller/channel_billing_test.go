package controller

import (
	"math"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestGetDeepSeekBalanceUSD(t *testing.T) {
	tests := []struct {
		name            string
		responseJSON    string
		usdExchangeRate float64
		want            float64
		wantErrContains string
	}{
		{
			name:            "prefers USD when USD precedes CNY",
			responseJSON:    `{"balance_infos":[{"currency":"USD","total_balance":"12.50"},{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: 7.3,
			want:            12.5,
		},
		{
			name:            "prefers USD when CNY precedes USD",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"73.00"},{"currency":"USD","total_balance":"12.50"}]}`,
			usdExchangeRate: 7.3,
			want:            12.5,
		},
		{
			name:            "converts CNY when USD is absent",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: 7.3,
			want:            10,
		},
		{
			name:            "converts CNY when USD balance is zero",
			responseJSON:    `{"balance_infos":[{"currency":"USD","total_balance":"0.00"},{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: 7.3,
			want:            10,
		},
		{
			name:            "converts CNY when zero USD follows CNY",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"73.00"},{"currency":"USD","total_balance":"0.00"}]}`,
			usdExchangeRate: 7.3,
			want:            10,
		},
		{
			name:            "returns zero when USD balance is zero and CNY is absent",
			responseJSON:    `{"balance_infos":[{"currency":"USD","total_balance":"0.00"}]}`,
			usdExchangeRate: 7.3,
			want:            0,
		},
		{
			name:            "returns error when USD and CNY are absent",
			responseJSON:    `{"balance_infos":[{"currency":"EUR","total_balance":"10.00"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "currency USD or CNY not found",
		},
		{
			name:            "returns USD parse error instead of falling back to CNY",
			responseJSON:    `{"balance_infos":[{"currency":"USD","total_balance":"invalid"},{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "invalid syntax",
		},
		{
			name:            "rejects NaN USD balance",
			responseJSON:    `{"balance_infos":[{"currency":"USD","total_balance":"NaN"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "USD balance must be finite",
		},
		{
			name:            "rejects negative USD balance",
			responseJSON:    `{"balance_infos":[{"currency":"USD","total_balance":"-1.00"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "USD balance must be non-negative",
		},
		{
			name:            "rejects positive infinity CNY balance",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"+Inf"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "CNY balance must be finite",
		},
		{
			name:            "rejects negative CNY balance",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"-7.30"}]}`,
			usdExchangeRate: 7.3,
			wantErrContains: "CNY balance must be non-negative",
		},
		{
			name:            "returns error for non-positive CNY exchange rate",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: 0,
			wantErrContains: "USD exchange rate must be greater than zero",
		},
		{
			name:            "rejects NaN CNY exchange rate",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: math.NaN(),
			wantErrContains: "USD exchange rate must be finite",
		},
		{
			name:            "rejects positive infinity CNY exchange rate",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"73.00"}]}`,
			usdExchangeRate: math.Inf(1),
			wantErrContains: "USD exchange rate must be finite",
		},
		{
			name:            "rejects CNY conversion overflow",
			responseJSON:    `{"balance_infos":[{"currency":"CNY","total_balance":"1.7976931348623157e+308"}]}`,
			usdExchangeRate: math.SmallestNonzeroFloat64,
			wantErrContains: "converted USD balance must be finite",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var response DeepSeekUsageResponse
			require.NoError(t, common.Unmarshal([]byte(test.responseJSON), &response))

			balance, err := getDeepSeekBalanceUSD(response, test.usdExchangeRate)
			if test.wantErrContains != "" {
				require.Error(t, err)
				assert.Contains(t, err.Error(), test.wantErrContains)
				return
			}

			require.NoError(t, err)
			assert.InDelta(t, test.want, balance, 1e-12)
		})
	}
}

func TestUpdateChannelNewAPIBalanceUsesTheSmallerRemainingQuota(t *testing.T) {
	for _, tc := range []struct {
		name    string
		usage   string
		want    float64
		wantErr string
	}{
		{name: "user quota below the key quota", usage: `{"code":true,"data":{"total_available":2000000,"unlimited_quota":false,"user_quota":{"total_available":500000}}}`, want: 0.5},
		{name: "key quota below the user quota", usage: `{"code":true,"data":{"total_available":500000,"unlimited_quota":false,"user_quota":{"total_available":2000000}}}`, want: 0.5},
		{name: "unlimited key uses the user quota", usage: `{"code":true,"data":{"total_available":0,"unlimited_quota":true,"user_quota":{"total_available":3000000}}}`, want: 3},
		{name: "key quota alone without user quota", usage: `{"code":true,"data":{"total_available":1500000,"unlimited_quota":false}}`, want: 1.5},
		{name: "unlimited key without user quota", usage: `{"code":true,"data":{"total_available":0,"unlimited_quota":true}}`, wantErr: "Allow querying user quota"},
		{name: "upstream rejects the key", usage: `{"success":false,"message":"invalid token"}`, wantErr: "invalid token"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			setupSub2APIBalanceTest(t)
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case "/api/usage/token/":
					assert.Equal(t, "Bearer sk-upstream", r.Header.Get("Authorization"))
					_, _ = w.Write([]byte(tc.usage))
				case "/api/status":
					assert.Empty(t, r.Header.Get("Authorization"), "the key is not sent to the public status endpoint")
					_, _ = w.Write([]byte(`{"success":true,"data":{"quota_per_unit":1000000}}`))
				default:
					http.NotFound(w, r)
				}
			}))
			defer server.Close()
			baseURL := server.URL + "/"
			channel := &model.Channel{Type: constant.ChannelTypeNewAPI, BaseURL: &baseURL, Key: "sk-upstream", Name: "new-api-upstream"}
			require.NoError(t, model.DB.Create(channel).Error)

			result, err := updateChannelBalance(channel)
			if tc.wantErr != "" {
				require.ErrorContains(t, err, tc.wantErr)
				return
			}
			require.NoError(t, err)
			assert.InDelta(t, tc.want, result.Balance, 1e-9)
			assert.InDelta(t, tc.want, channel.Balance, 1e-9)
		})
	}
}

func TestUpdateChannelBalanceDiscoversTheEndpointOfACustomBaseURL(t *testing.T) {
	const (
		sub2API      = "/v1/usage"
		newAPI       = "/api/usage/token/"
		newAPIStatus = "/api/status"
		subscription = "/v1/dashboard/billing/subscription"
		openAIUsage  = "/v1/dashboard/billing/usage"
	)
	tests := []struct {
		name        string
		channelType int
		responses   map[string]string
		statuses    map[string]int
		want        float64
		wantErr     string
		wantPaths   []string
	}{
		{
			name:        "Sub2API behind a DeepSeek channel",
			channelType: constant.ChannelTypeDeepSeek,
			responses:   map[string]string{sub2API: `{"remaining":12.5,"isValid":true}`},
			want:        12.5,
			wantPaths:   []string{sub2API},
		},
		{
			name:        "Sub2API behind an Anthropic channel",
			channelType: constant.ChannelTypeAnthropic,
			responses:   map[string]string{sub2API: `{"balance":3,"isValid":true}`},
			want:        3,
			wantPaths:   []string{sub2API},
		},
		{
			name:        "New API behind a Gemini channel",
			channelType: constant.ChannelTypeGemini,
			responses: map[string]string{
				newAPI:       `{"code":true,"data":{"total_available":1000000}}`,
				newAPIStatus: `{"data":{"quota_per_unit":500000}}`,
			},
			want:      2,
			wantPaths: []string{sub2API, newAPI, newAPIStatus},
		},
		{
			name:        "OpenAI billing after answers that are not a balance",
			channelType: constant.ChannelTypeOpenAI,
			responses: map[string]string{
				sub2API:      `<!doctype html>`,
				newAPI:       `{"error":{"message":"not found"}}`,
				subscription: `{"hard_limit_usd":10,"has_payment_method":true}`,
				openAIUsage:  `{"total_usage":250}`,
			},
			want:      7.5,
			wantPaths: []string{sub2API, newAPI, subscription, openAIUsage},
		},
		{
			name:        "unlimited New API key does not fall through to its placeholder limit",
			channelType: constant.ChannelTypeOpenAI,
			responses: map[string]string{
				newAPI:       `{"code":true,"data":{"unlimited_quota":true}}`,
				subscription: `{"hard_limit_usd":100000000}`,
				openAIUsage:  `{"total_usage":0}`,
			},
			wantErr:   "unlimited quota",
			wantPaths: []string{sub2API, newAPI},
		},
		{
			name:        "rejected key is reported instead of a missing endpoint",
			channelType: constant.ChannelTypeOpenAI,
			statuses:    map[string]int{sub2API: http.StatusUnauthorized},
			wantErr:     "status code: 401",
			wantPaths:   []string{sub2API, newAPI, subscription},
		},
		{
			name:        "JSON errors with status 200 are not a zero balance",
			channelType: constant.ChannelTypeOpenAI,
			responses: map[string]string{
				sub2API:      `{"error":"not found"}`,
				newAPI:       `{"error":"not found"}`,
				subscription: `{"error":"not found"}`,
				openAIUsage:  `{"error":"not found"}`,
			},
			wantErr:   "No supported balance endpoint",
			wantPaths: []string{sub2API, newAPI, subscription},
		},
		{
			name:        "types whose key is not a bearer token are not probed",
			channelType: constant.ChannelTypeVertexAi,
			responses:   map[string]string{sub2API: `{"balance":3}`},
			wantErr:     "Not implemented yet",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			setupSub2APIBalanceTest(t)
			var paths []string
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				paths = append(paths, r.URL.Path)
				if status, ok := tt.statuses[r.URL.Path]; ok {
					w.WriteHeader(status)
					return
				}
				body, ok := tt.responses[r.URL.Path]
				if !ok {
					http.NotFound(w, r)
					return
				}
				_, _ = w.Write([]byte(body))
			}))
			defer server.Close()
			channel := &model.Channel{Type: tt.channelType, BaseURL: &server.URL, Key: "sk-test", Name: "discovery"}
			require.NoError(t, model.DB.Create(channel).Error)
			require.NoError(t, model.DB.Model(channel).Update("balance", 1.25).Error)

			result, err := updateChannelBalance(channel)

			assert.Equal(t, tt.wantPaths, paths)
			want := tt.want
			if tt.wantErr != "" {
				require.ErrorContains(t, err, tt.wantErr)
				want = 1.25 // a failed query keeps the last balance
			} else {
				require.NoError(t, err)
				assert.InDelta(t, tt.want, result.Balance, 1e-9)
			}
			var stored model.Channel
			require.NoError(t, model.DB.First(&stored, channel.Id).Error)
			assert.InDelta(t, want, stored.Balance, 1e-9)
		})
	}
}

func TestDiscoversBalanceEndpointOnlyOffTheOfficialHost(t *testing.T) {
	for baseURL, want := range map[string]bool{
		"":                                   false,
		"https://api.deepseek.com":           false,
		"https://API.deepseek.com/anthropic": false,
		"https://relay.example.com":          true,
	} {
		channel := &model.Channel{Type: constant.ChannelTypeDeepSeek, BaseURL: &baseURL}
		assert.Equal(t, want, discoversBalanceEndpoint(channel), baseURL)
	}
}
