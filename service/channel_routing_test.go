package service

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

var (
	routingSuccess = perfmetrics.Sample{Success: true, HasTtft: true, TtftMs: 1000, OutputTokens: 500, GenerationMs: 5000}
	routingFailure = perfmetrics.Sample{}
)

func routingTiers(ids ...[]int) [][]*model.Channel {
	tiers := make([][]*model.Channel, len(ids))
	for i, tier := range ids {
		for _, id := range tier {
			tiers[i] = append(tiers[i], &model.Channel{Id: id})
		}
	}
	return tiers
}

func routingIDs(channels []*model.Channel) []int {
	ids := make([]int, len(channels))
	for i, channel := range channels {
		ids[i] = channel.Id
	}
	return ids
}

func recordRouting(r *channelRouter, now time.Time, channelID int, sample perfmetrics.Sample, count int) {
	for range count {
		r.finish(now, r.begin(now, channelModelKey{channelID, "m"}, false), sample, true, false)
	}
}

func pickRates(r *channelRouter, now time.Time, ids ...int) map[int]int {
	picked := map[int]int{}
	for range 200 {
		picked[r.pick(now, routingTiers(ids)[0], "m", 0, false).Id]++
	}
	return picked
}

func TestNextTierExhaustsPriorityFirst(t *testing.T) {
	tiers := routingTiers([]int{1, 2}, []int{3}, []int{4, 5})
	for _, tc := range []struct {
		attempted []string
		want      []int
	}{
		{nil, []int{1, 2}},
		{[]string{"1"}, []int{2}},
		{[]string{"1", "2"}, []int{3}},
		{[]string{"4", "1", "2"}, []int{3}},
		{[]string{"1", "2", "3"}, []int{4, 5}},
		{[]string{"1", "2", "3", "4", "5"}, []int{1, 2}},
		{[]string{"1", "2", "3", "4", "5", "2"}, []int{1}},
	} {
		assert.Equal(t, tc.want, routingIDs(nextTier(tiers, tc.attempted)), "%v", tc.attempted)
	}
}

func TestRoutingPicksByPerformance(t *testing.T) {
	now := time.Now()
	t.Run("without data every channel gets traffic", func(t *testing.T) {
		assert.Len(t, pickRates(newChannelRouter(), now, 1, 2, 3), 3)
	})
	t.Run("failing channel is avoided", func(t *testing.T) {
		r := newChannelRouter()
		recordRouting(r, now, 1, routingSuccess, 40)
		recordRouting(r, now, 2, routingSuccess, 28)
		recordRouting(r, now, 2, routingFailure, 4)
		recordRouting(r, now, 2, routingSuccess, 8)
		assert.Equal(t, map[int]int{1: 200}, pickRates(r, now, 1, 2))
	})
	t.Run("slow channel is avoided until its samples fade", func(t *testing.T) {
		r := newChannelRouter()
		slow := routingSuccess
		slow.TtftMs, slow.GenerationMs = 3000, 15000
		recordRouting(r, now, 1, routingSuccess, 40)
		recordRouting(r, now, 2, slow, 40)
		assert.Equal(t, map[int]int{1: 200}, pickRates(r, now, 1, 2))
		later := now.Add(5 * time.Hour)
		recordRouting(r, later, 1, routingSuccess, 40)
		assert.Len(t, pickRates(r, later, 1, 2), 2)
	})
	t.Run("cache misses only matter to sessions", func(t *testing.T) {
		r := newChannelRouter()
		for id, cached := range map[int]int64{1: 9000, 2: 8000} {
			sample := routingSuccess
			sample.InputTokens, sample.CachedTokens = 10000, cached
			for range 40 {
				r.finish(now, r.begin(now, channelModelKey{id, "m"}, true), sample, true, false)
			}
		}
		assert.Len(t, pickRates(r, now, 1, 2), 2)
		for range 50 {
			assert.Equal(t, 1, r.pick(now, routingTiers([]int{1, 2})[0], "m", 0, true).Id)
		}
	})
	t.Run("serving only huge prompts does not look slow", func(t *testing.T) {
		r := newChannelRouter()
		later := now.Add(5 * time.Hour)
		large, huge := routingSuccess, routingSuccess
		large.InputTokens, large.TtftMs = 50_000, 5000
		huge.InputTokens, huge.TtftMs = 300_000, 15000
		// The first round only teaches the model's usual speeds.
		for _, at := range []time.Time{now, later} {
			recordRouting(r, at, 1, large, 40)
			recordRouting(r, at, 2, huge, 40)
		}
		assert.Len(t, pickRates(r, later, 1, 2), 2)
	})
	t.Run("equal channels share by running requests", func(t *testing.T) {
		r := newChannelRouter()
		running := r.begin(now, channelModelKey{1, "m"}, false)
		assert.Equal(t, map[int]int{2: 200}, pickRates(r, now, 1, 2))
		running.Cancel()
		assert.Empty(t, r.inFlight)
		assert.Len(t, pickRates(r, now, 1, 2), 2)
	})
}

func TestChannelBreaker(t *testing.T) {
	now := time.Now()
	key := channelModelKey{1, "m"}
	available := func(r *channelRouter, now time.Time) [][]int {
		var ids [][]int
		for _, tier := range r.withoutBlocked(now, routingTiers([]int{1}, []int{2}), "m") {
			ids = append(ids, routingIDs(tier))
		}
		return ids
	}

	r := newChannelRouter()
	recordRouting(r, now, 1, routingFailure, 4)
	recordRouting(r, now, 1, routingSuccess, 1)
	recordRouting(r, now, 1, routingFailure, 4)
	assert.Equal(t, [][]int{{1}, {2}}, available(r, now))
	stale := r.begin(now, key, false)
	recordRouting(r, now.Add(time.Second), 1, routingFailure, 1)
	now = now.Add(time.Second)
	assert.Equal(t, [][]int{{2}}, available(r, now))
	assert.Equal(t, "open", r.status(now, key).State)
	assert.Equal(t, [][]int{{1}, {2}}, func() [][]int {
		all := newChannelRouter()
		recordRouting(all, now, 1, routingFailure, 5)
		recordRouting(all, now, 2, routingFailure, 5)
		return available(all, now)
	}(), "with every breaker open the breakers are ignored")

	r.finish(now, stale, routingSuccess, true, false)
	assert.Equal(t, [][]int{{2}}, available(r, now), "a request from before the outage does not close the breaker")

	now = now.Add(breakerCooldown)
	assert.Equal(t, [][]int{{1}, {2}}, available(r, now))
	probe := r.begin(now, key, false)
	assert.Equal(t, [][]int{{2}}, available(r, now), "one probe at a time")
	r.finish(now, probe, routingFailure, true, false)
	now = now.Add(breakerCooldown)
	assert.Equal(t, [][]int{{2}}, available(r, now), "a failed probe doubles the cooldown")
	now = now.Add(breakerCooldown)
	recordRouting(r, now, 1, routingSuccess, 1)
	assert.Equal(t, [][]int{{1}, {2}}, available(r, now))
	recordRouting(r, now, 1, routingFailure, 4)
	assert.Equal(t, [][]int{{1}, {2}}, available(r, now), "a recovered channel starts with a clean record")

	r = newChannelRouter()
	for range 30 {
		r.finish(now, r.begin(now, key, false), routingFailure, true, true)
	}
	assert.Equal(t, [][]int{{1}, {2}}, available(r, now), "rate limits do not open the breaker")
	assert.InDelta(t, 1, r.health[1].failures.mean(0), 1e-9)

	r = newChannelRouter()
	for range 7 {
		recordRouting(r, now, 1, routingFailure, 1)
		recordRouting(r, now, 1, routingSuccess, 2)
	}
	assert.Equal(t, [][]int{{1}, {2}}, available(r, now))
	recordRouting(r, now, 1, routingFailure, 1)
	assert.Equal(t, [][]int{{2}}, available(r, now), "a third of more than 20 attempts failing opens the breaker")
}

func TestHealthChecksOnlyReachTheBreaker(t *testing.T) {
	previous := routing
	t.Cleanup(func() { routing = previous })
	upstreamErr := types.InitOpenAIError("server_error", http.StatusBadGateway)
	for _, tc := range []struct {
		name    string
		format  types.RelayFormat
		bytes   int64
		session bool
		counted bool
	}{
		{"small text without a session", types.RelayFormatOpenAIResponses, 31_999, false, false},
		{"small Claude text without a session", types.RelayFormatClaude, 200, false, false},
		{"small text in a session", types.RelayFormatOpenAIResponses, 200, true, true},
		{"large text without a session", types.RelayFormatOpenAIResponses, 32_000, false, true},
		{"unknown size", types.RelayFormatOpenAIResponses, -1, false, true},
		{"image", types.RelayFormatOpenAIImage, 200, false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			routing = newChannelRouter()
			ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
			ctx.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
			ctx.Request.ContentLength = tc.bytes
			if tc.session {
				ctx.Set(ginKeyChannelAffinityCacheKey, "session")
			}
			info := &relaycommon.RelayInfo{OriginModelName: "m", RelayFormat: tc.format, StartTime: time.Now()}
			for range breakerConsecutiveFailures {
				BeginChannelAttempt(ctx, info, 1, false).End(context.Background(), info, upstreamErr)
			}
			assert.Equal(t, tc.counted, routing.health[1] != nil)
			assert.True(t, routing.blocked(time.Now(), channelModelKey{1, "m"}), "failures always reach the breaker")
			assert.Empty(t, routing.inFlight)
		})
	}
}

func TestChannelRoutingModes(t *testing.T) {
	db := setupChannelSelectAutoGroupsTest(t)
	const modelName = "routing-mode-model"
	createChannelSelectAutoGroupsChannel(t, db, 2201, "default", modelName)
	createChannelSelectAutoGroupsChannel(t, db, 2202, "default", modelName)
	model.InitChannelCache()
	setting, affinity := operation_setting.GetChannelRoutingSetting(), operation_setting.GetChannelAffinitySetting()
	previousMode, previousAffinity, previousRouting := setting.Mode, *affinity, routing
	t.Cleanup(func() { setting.Mode, *affinity, routing = previousMode, previousAffinity, previousRouting })
	routing = newChannelRouter()

	newContext := func() *gin.Context {
		ctx, _ := gin.CreateTestContext(httptest.NewRecorder())
		ctx.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", nil)
		ctx.Request.Header.Set("X-Session", t.Name())
		common.SetContextKey(ctx, constant.ContextKeyUserGroup, "default")
		return ctx
	}
	newInfo := func() *relaycommon.RelayInfo {
		return &relaycommon.RelayInfo{OriginModelName: modelName, StartTime: time.Now()}
	}
	upstreamErr := types.InitOpenAIError("server_error", http.StatusBadGateway)
	for range breakerConsecutiveFailures {
		BeginChannelAttempt(newContext(), newInfo(), 2201, false).End(context.Background(), newInfo(), upstreamErr)
	}
	BeginChannelAttempt(newContext(), newInfo(), 2202, false).End(context.Background(), newInfo(),
		types.NewErrorWithStatusCode(errors.New("bad"), types.ErrorCodeInvalidRequest, http.StatusBadRequest))
	assert.Nil(t, routing.health[2202], "a client error says nothing about the channel")
	assert.Empty(t, routing.inFlight)

	selected := func(mode string) (ids map[int]bool, suggested map[int]bool) {
		setting.Mode = mode
		ids, suggested = map[int]bool{}, map[int]bool{}
		for range 60 {
			ctx := newContext()
			channel, _, err := CacheGetRandomSatisfiedChannel(&RetryParam{Ctx: ctx, TokenGroup: "default", ModelName: modelName})
			require.NoError(t, err)
			ids[channel.Id] = true
			RequestPolicy(ctx).BeginAttempt(channel, "default")
			suggested[RequestPolicy(ctx).Events()[0].SuggestedChannelID] = true
		}
		return ids, suggested
	}
	ids, suggested := selected(operation_setting.ChannelRoutingOff)
	assert.Equal(t, map[int]bool{2201: true, 2202: true}, ids)
	assert.Equal(t, map[int]bool{0: true}, suggested)
	ids, suggested = selected(operation_setting.ChannelRoutingObserve)
	assert.Equal(t, map[int]bool{2201: true, 2202: true}, ids)
	assert.Equal(t, map[int]bool{2202: true}, suggested)
	ids, suggested = selected(operation_setting.ChannelRoutingOn)
	assert.Equal(t, map[int]bool{2202: true}, ids)
	assert.Equal(t, map[int]bool{0: true}, suggested)

	// A session leaves its broken channel only when it may switch.
	for sessionMode, want := range map[string]int{"prefer": 2202, "strict": 2201} {
		*affinity = operation_setting.ChannelAffinitySetting{
			Enabled: true, DefaultTTLSeconds: 60, MaxEntries: 100, KeepOnChannelDisabled: true,
			Rules: []operation_setting.ChannelAffinityRule{{
				Name: t.Name() + sessionMode, ModelRegex: []string{"^" + modelName + "$"}, SessionMode: sessionMode, IncludeRuleName: true,
				KeySources: []operation_setting.ChannelAffinityKeySource{{Type: "request_header", Key: "X-Session"}},
			}},
		}
		ctx := newContext()
		_, found := GetPreferredChannelByAffinity(ctx, modelName, "default")
		require.False(t, found)
		RecordChannelAffinity(ctx, 2201)
		t.Cleanup(func() { ClearCurrentChannelAffinityCache(ctx) })
		ctx = newContext()
		channel, _, selectErr := SelectChannelForRequest(ctx, modelName, &RetryParam{Ctx: ctx, TokenGroup: "default", ModelName: modelName})
		require.Nil(t, selectErr)
		assert.Equal(t, want, channel.Id, sessionMode)
		assert.Equal(t, sessionMode == "strict", IsAffinityChannel(ctx, 2201))
	}
}
