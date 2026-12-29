package service

import (
	"context"
	"math"
	"math/rand/v2"
	"net/http"
	"slices"
	"strconv"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/model"
	perfmetrics "github.com/QuantumNous/new-api/pkg/perf_metrics"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/gin-gonic/gin"
)

const (
	routingHalfLife         = 30 * time.Minute
	routingBaselineHalfLife = 24 * time.Hour
	routingMinSamples       = 10
	routingTolerance        = 0.1
	routingFailureCost      = 3
	routingCacheMissCost    = 3
	routingTypicalOutput    = 500
	routingDefaultTps       = 60
	routingDefaultTtft      = 5.0
	routingDefaultCacheRate = 0.8
	// About 8K tokens; the health checks seen in production stay below it.
	routingProbeMaxBytes = 32_000

	breakerConsecutiveFailures = 5
	breakerFailureRate         = 0.3
	breakerMinSamples          = 20
	breakerCooldown            = 30 * time.Second
	breakerMaxCooldown         = 10 * time.Minute
)

// decayedMean is an average whose samples lose half their weight per half-life.
type decayedMean struct{ weight, sum float64 }

func (m *decayedMean) add(value float64) { m.weight++; m.sum += value }

func (m *decayedMean) scale(factor float64) { m.weight *= factor; m.sum *= factor }

func (m *decayedMean) mean(fallback float64) float64 {
	if m.weight < 1e-9 {
		return fallback
	}
	return m.sum / m.weight
}

func decayFactor(elapsed, halfLife time.Duration) float64 {
	return math.Exp2(-float64(max(elapsed, 0)) / float64(halfLife))
}

// channelHealth pools a channel's recent attempts over all models. The speeds
// are relative to each model's baseline: 1 is average and 2 takes twice as long.
type channelHealth struct {
	updated                                  time.Time
	failures, ttft, generation, cachedTokens decayedMean
}

type modelBaseline struct {
	updated time.Time
	ttft    [5]decayedMean // seconds by prompt size
	tps     decayedMean
}

func (b *modelBaseline) averageTtft(bucket int) float64 {
	if b == nil {
		return routingDefaultTtft
	}
	if b.ttft[bucket].weight >= 30 {
		return b.ttft[bucket].mean(routingDefaultTtft)
	}
	total := decayedMean{}
	for _, value := range b.ttft {
		total.weight += value.weight
		total.sum += value.sum
	}
	return total.mean(routingDefaultTtft)
}

func (b *modelBaseline) averageTps() float64 {
	if b == nil || b.tps.weight < 5 {
		return routingDefaultTps
	}
	return b.tps.mean(routingDefaultTps)
}

func promptBucket(tokens int64) int {
	switch {
	case tokens < 4_000:
		return 0
	case tokens < 32_000:
		return 1
	case tokens < 128_000:
		return 2
	case tokens < 256_000:
		return 3
	}
	return 4
}

type channelModelKey struct {
	channelID int
	model     string
}

type channelBreaker struct {
	updated     time.Time
	outcomes    decayedMean
	consecutive int
	// cooldown is zero while the breaker is closed.
	cooldown  time.Duration
	openedAt  time.Time
	openUntil time.Time
}

// channelRouter holds this node's recent channel performance in memory; it
// starts empty after a restart.
type channelRouter struct {
	mu        sync.Mutex
	health    map[int]*channelHealth
	baselines map[string]*modelBaseline
	breakers  map[channelModelKey]*channelBreaker
	inFlight  map[int]int
}

func newChannelRouter() *channelRouter {
	return &channelRouter{
		health: map[int]*channelHealth{}, baselines: map[string]*modelBaseline{},
		breakers: map[channelModelKey]*channelBreaker{}, inFlight: map[int]int{},
	}
}

var routing = newChannelRouter()

// ChannelAttempt is one try of a request on one channel.
type ChannelAttempt struct {
	router       *channelRouter
	key          channelModelKey
	start        time.Time
	boundSession bool
	probe        bool
	// healthCheck marks a request that looks like a client's availability check.
	healthCheck bool
	once        sync.Once
}

// BeginChannelAttempt starts timing one try on a channel. boundSession tells
// that the session already ran on this channel, so its cache should be warm.
func BeginChannelAttempt(c *gin.Context, info *relaycommon.RelayInfo, channelID int, boundSession bool) *ChannelAttempt {
	info.ResetFirstResponse()
	attempt := routing.begin(time.Now(), channelModelKey{channelID, info.OriginModelName}, boundSession)
	attempt.healthCheck = looksLikeHealthCheck(c, info)
	return attempt
}

// looksLikeHealthCheck recognizes small text requests outside any session. It
// uses only what is known before the answer, so that failed and successful
// checks are left out alike.
func looksLikeHealthCheck(c *gin.Context, info *relaycommon.RelayInfo) bool {
	switch info.RelayFormat {
	case types.RelayFormatOpenAI, types.RelayFormatOpenAIResponses, types.RelayFormatClaude, types.RelayFormatGemini:
	default:
		return false
	}
	if _, _, hasSession := getChannelAffinityContext(c); hasSession {
		return false
	}
	return c.Request.ContentLength > 0 && c.Request.ContentLength < routingProbeMaxBytes
}

func (r *channelRouter) begin(now time.Time, key channelModelKey, boundSession bool) *ChannelAttempt {
	attempt := &ChannelAttempt{router: r, key: key, start: now, boundSession: boundSession}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.inFlight[key.channelID]++
	if breaker := r.breakers[key]; breaker != nil && breaker.cooldown > 0 && !now.Before(breaker.openUntil) {
		// The first attempt after the cooldown is the probe; others keep
		// avoiding the channel until it reports back.
		attempt.probe = true
		breaker.openUntil = now.Add(breaker.cooldown)
	}
	return attempt
}

// End records the outcome. Only the first call counts, so a deferred call can
// cover panics and early returns.
func (a *ChannelAttempt) End(ctx context.Context, info *relaycommon.RelayInfo, apiErr *types.NewAPIError) {
	if a == nil {
		return
	}
	a.once.Do(func() {
		sample, ok := perfmetrics.ChannelAttemptSample(ctx, info, apiErr, a.start)
		if ok {
			perfmetrics.RecordChannel(a.key.channelID, sample)
		}
		a.router.finish(time.Now(), a, sample, ok, attemptRateLimited(info, apiErr))
	})
}

// Cancel ends an attempt that says nothing about the channel.
func (a *ChannelAttempt) Cancel() {
	if a != nil {
		a.once.Do(func() { a.router.finish(time.Now(), a, perfmetrics.Sample{}, false, false) })
	}
}

func attemptRateLimited(info *relaycommon.RelayInfo, apiErr *types.NewAPIError) bool {
	if apiErr != nil {
		return apiErr.Root().StatusCode == http.StatusTooManyRequests
	}
	if info == nil {
		return false
	}
	stream := info.StreamStatus.OutcomeSnapshot()
	return stream.ErrorStatus == http.StatusTooManyRequests || stream.ErrorCode == "rate_limit_exceeded"
}

func (r *channelRouter) finish(now time.Time, attempt *ChannelAttempt, sample perfmetrics.Sample, counted, rateLimited bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	id := attempt.key.channelID
	if r.inFlight[id]--; r.inFlight[id] <= 0 {
		delete(r.inFlight, id)
	}
	if !counted {
		return
	}
	// Health checks still trip and close the breaker, but their speed and
	// success say little about real requests.
	if !attempt.healthCheck {
		r.recordHealth(now, attempt, sample)
	}
	if !rateLimited {
		r.recordBreaker(now, attempt, sample.Success)
	}
}

func (r *channelRouter) recordHealth(now time.Time, attempt *ChannelAttempt, sample perfmetrics.Sample) {
	health := r.health[attempt.key.channelID]
	if health == nil {
		health = &channelHealth{updated: now}
		r.health[attempt.key.channelID] = health
	}
	factor := decayFactor(now.Sub(health.updated), routingHalfLife)
	for _, value := range []*decayedMean{&health.failures, &health.ttft, &health.generation, &health.cachedTokens} {
		value.scale(factor)
	}
	health.updated = now
	if !sample.Success {
		health.failures.add(1)
		return
	}
	health.failures.add(0)
	if attempt.boundSession && sample.InputTokens > 1024 {
		health.cachedTokens.add(min(float64(sample.CachedTokens)/float64(sample.InputTokens), 1))
	}
	if !sample.HasTtft {
		return
	}
	baseline := r.baselines[attempt.key.model]
	if baseline == nil {
		baseline = &modelBaseline{updated: now}
		r.baselines[attempt.key.model] = baseline
	}
	factor = decayFactor(now.Sub(baseline.updated), routingBaselineHalfLife)
	for i := range baseline.ttft {
		baseline.ttft[i].scale(factor)
	}
	baseline.tps.scale(factor)
	baseline.updated = now

	bucket, ttft := promptBucket(sample.InputTokens), max(float64(sample.TtftMs), 1)/1000
	baseline.ttft[bucket].add(ttft)
	health.ttft.add(ttft / baseline.averageTtft(bucket))
	// Short answers mostly measure how the upstream batches its output.
	if sample.OutputTokens >= 200 && sample.GenerationMs > 1000 {
		tps := min(float64(sample.OutputTokens)*1000/float64(sample.GenerationMs), 400)
		baseline.tps.add(tps)
		health.generation.add(baseline.averageTps() / tps)
	}
}

func (r *channelRouter) recordBreaker(now time.Time, attempt *ChannelAttempt, success bool) {
	breaker := r.breakers[attempt.key]
	if breaker == nil {
		breaker = &channelBreaker{updated: now}
		r.breakers[attempt.key] = breaker
	}
	if breaker.cooldown > 0 {
		switch {
		case success && !attempt.start.Before(breaker.openedAt):
			*breaker = channelBreaker{updated: now}
		case !success && attempt.probe:
			breaker.cooldown = min(breaker.cooldown*2, breakerMaxCooldown)
			breaker.openedAt, breaker.openUntil = now, now.Add(breaker.cooldown)
		}
		return
	}
	breaker.outcomes.scale(decayFactor(now.Sub(breaker.updated), routingHalfLife))
	breaker.updated = now
	if success {
		breaker.consecutive = 0
		breaker.outcomes.add(0)
		return
	}
	breaker.consecutive++
	breaker.outcomes.add(1)
	if breaker.consecutive >= breakerConsecutiveFailures ||
		breaker.outcomes.weight >= breakerMinSamples && breaker.outcomes.mean(0) >= breakerFailureRate {
		breaker.cooldown = breakerCooldown
		breaker.openedAt, breaker.openUntil = now, now.Add(breakerCooldown)
	}
}

func (r *channelRouter) blocked(now time.Time, key channelModelKey) bool {
	breaker := r.breakers[key]
	return breaker != nil && breaker.cooldown > 0 && now.Before(breaker.openUntil)
}

// withoutBlocked drops the channels whose breaker is open, or keeps them all
// when nothing else could serve the model.
func (r *channelRouter) withoutBlocked(now time.Time, tiers [][]*model.Channel, modelName string) [][]*model.Channel {
	r.mu.Lock()
	defer r.mu.Unlock()
	available := make([][]*model.Channel, 0, len(tiers))
	for _, tier := range tiers {
		kept := make([]*model.Channel, 0, len(tier))
		for _, channel := range tier {
			if !r.blocked(now, channelModelKey{channel.Id, modelName}) {
				kept = append(kept, channel)
			}
		}
		if len(kept) > 0 {
			available = append(available, kept)
		}
	}
	if len(available) == 0 {
		return tiers
	}
	return available
}

// cost estimates the seconds a request spends on the channel, raised by its
// failures and cache misses, and how many recent attempts the estimate rests on.
func (r *channelRouter) cost(now time.Time, key channelModelKey, bucket int, cacheable bool) (cost, samples float64) {
	health := r.health[key.channelID]
	if health == nil {
		return 0, 0
	}
	baseline := r.baselines[key.model]
	seconds := health.ttft.mean(1)*baseline.averageTtft(bucket) +
		health.generation.mean(1)*routingTypicalOutput/baseline.averageTps()
	penalty := 1 + routingFailureCost*health.failures.mean(0)
	if cacheable {
		penalty += routingCacheMissCost * (1 - health.cachedTokens.mean(routingDefaultCacheRate))
	}
	return seconds * penalty, health.failures.weight * decayFactor(now.Sub(health.updated), routingHalfLife)
}

// pick returns the channel with the fewest running requests among those whose
// cost is close to the lowest. Costs with few samples lean towards the best
// known one, so new and recovering channels keep getting traffic.
func (r *channelRouter) pick(now time.Time, channels []*model.Channel, modelName string, promptTokens int64, cacheable bool) *model.Channel {
	r.mu.Lock()
	defer r.mu.Unlock()
	costs, samples := make([]float64, len(channels)), make([]float64, len(channels))
	best, bestAny := math.Inf(1), math.Inf(1)
	for i, channel := range channels {
		costs[i], samples[i] = r.cost(now, channelModelKey{channel.Id, modelName}, promptBucket(promptTokens), cacheable)
		if samples[i] > 0 {
			bestAny = min(bestAny, costs[i])
		}
		if samples[i] >= routingMinSamples {
			best = min(best, costs[i])
		}
	}
	if math.IsInf(best, 1) {
		best = bestAny
	}
	if math.IsInf(best, 1) {
		best = 1
	}
	for i := range costs {
		costs[i] = (samples[i]*costs[i] + routingMinSamples*best) / (samples[i] + routingMinSamples)
	}
	limit := slices.Min(costs) * (1 + routingTolerance)
	var chosen *model.Channel
	ties := 0
	for i, channel := range channels {
		if costs[i] > limit {
			continue
		}
		running := r.inFlight[channel.Id]
		if chosen == nil || running < r.inFlight[chosen.Id] {
			chosen, ties = channel, 1
		} else if running == r.inFlight[chosen.Id] {
			if ties++; rand.IntN(ties) == 0 {
				chosen = channel
			}
		}
	}
	return chosen
}

// nextTier returns the channels to try next: those attempted least often, and
// of these the ones with the highest priority. A retry therefore visits the
// rest of its tier, then the lower tiers, and then starts over.
func nextTier(tiers [][]*model.Channel, attempted []string) []*model.Channel {
	attempts := make(map[string]int, len(attempted))
	for _, id := range attempted {
		attempts[id]++
	}
	var next []*model.Channel
	fewest := math.MaxInt
	for _, tier := range tiers {
		tierFewest := math.MaxInt
		for _, channel := range tier {
			tierFewest = min(tierFewest, attempts[strconv.Itoa(channel.Id)])
		}
		if tierFewest < fewest {
			fewest, next = tierFewest, nil
			for _, channel := range tier {
				if attempts[strconv.Itoa(channel.Id)] == fewest {
					next = append(next, channel)
				}
			}
		}
	}
	return next
}

// selectGroupChannel picks the channel for the next attempt within one group,
// or nil when the group cannot serve the model.
func selectGroupChannel(c *gin.Context, group, modelName string, filters []dto.ChannelFilter) (*model.Channel, error) {
	tiers, err := model.SatisfiedChannelTiers(group, modelName, filters)
	if err != nil || len(tiers) == 0 {
		return nil, err
	}
	attempted := c.GetStringSlice("use_channel")
	mode := operation_setting.GetChannelRoutingSetting().Mode
	if mode == operation_setting.ChannelRoutingOff {
		return model.PickWeightedChannel(nextTier(tiers, attempted))
	}
	now := time.Now()
	_, _, cacheable := getChannelAffinityContext(c)
	promptTokens := int64(0)
	if c.Request != nil {
		// The prompt is not counted yet; a token takes about four bytes.
		promptTokens = c.Request.ContentLength / 4
	}
	picked := routing.pick(now, nextTier(routing.withoutBlocked(now, tiers, modelName), attempted), modelName, promptTokens, cacheable)
	if mode == operation_setting.ChannelRoutingOn {
		return picked, nil
	}
	RequestPolicy(c).SuggestedChannelID = picked.Id
	return model.PickWeightedChannel(nextTier(tiers, attempted))
}

// channelBreakerSkips tells whether a session should leave its channel because
// the breaker is open while another channel of the group can serve the model.
func channelBreakerSkips(group, modelName string, filters []dto.ChannelFilter, channelID int) bool {
	if operation_setting.GetChannelRoutingSetting().Mode != operation_setting.ChannelRoutingOn {
		return false
	}
	tiers, err := model.SatisfiedChannelTiers(group, modelName, filters)
	if err != nil {
		return false
	}
	return !slices.ContainsFunc(routing.withoutBlocked(time.Now(), tiers, modelName), func(tier []*model.Channel) bool {
		return slices.ContainsFunc(tier, func(channel *model.Channel) bool { return channel.Id == channelID })
	})
}

// ChannelRoutingStatus is what the router currently knows about one channel
// serving one model.
type ChannelRoutingStatus struct {
	// State is "open" while the breaker rejects the channel, "insufficient"
	// with too few recent attempts, and "normal" otherwise.
	State string `json:"state"`
	// CostSeconds is nil without recent attempts.
	CostSeconds *float64 `json:"cost_seconds"`
	InFlight    int      `json:"in_flight"`
}

func GetChannelRoutingStatus(channelID int, modelName string) ChannelRoutingStatus {
	return routing.status(time.Now(), channelModelKey{channelID, modelName})
}

func (r *channelRouter) status(now time.Time, key channelModelKey) ChannelRoutingStatus {
	r.mu.Lock()
	defer r.mu.Unlock()
	status := ChannelRoutingStatus{State: "normal", InFlight: r.inFlight[key.channelID]}
	cost, samples := r.cost(now, key, 1, true)
	if samples > 0 {
		cost = math.Round(cost*100) / 100
		status.CostSeconds = &cost
	}
	if breaker := r.breakers[key]; breaker != nil && breaker.cooldown > 0 {
		status.State = "open"
	} else if samples < routingMinSamples {
		status.State = "insufficient"
	}
	return status
}
