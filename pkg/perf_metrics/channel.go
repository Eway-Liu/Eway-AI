package perfmetrics

import (
	"cmp"
	"context"
	"math"
	"slices"
	"sync"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/model"
	relaycommon "github.com/QuantumNous/new-api/relay/common"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting/perf_metrics_setting"
)

type channelModel struct {
	channelID int
	model     string
}

type channelBucketKey struct {
	channelModel
	bucketTs int64
}

var channelBuckets sync.Map

// ChannelStatus is one channel's performance on one model over the window.
type ChannelStatus struct {
	ChannelID    int                `json:"channel_id"`
	Model        string             `json:"model"`
	RequestCount int64              `json:"request_count"`
	SuccessCount int64              `json:"success_count"`
	SuccessRate  float64            `json:"success_rate"`
	AvgTtftMs    int64              `json:"avg_ttft_ms"`
	AvgTps       float64            `json:"avg_tps"`
	CacheRate    *float64           `json:"cache_rate"`
	Series       []GroupStatusPoint `json:"series"`
}

// ChannelAttemptSample turns one channel attempt that began at start into a
// sample; false means the outcome says nothing about the channel.
func ChannelAttemptSample(ctx context.Context, info *relaycommon.RelayInfo, apiErr *types.NewAPIError, start time.Time) (Sample, bool) {
	if info == nil {
		return Sample{}, false
	}
	sample, ok := relaySample(ctx, info, apiErr, start)
	if !sample.HasTtft {
		// Without a first token the generation time would include the wait.
		sample.OutputTokens, sample.GenerationMs = 0, 0
	}
	return sample, ok
}

// RecordChannel adds one channel attempt to the administrators' statistics.
func RecordChannel(channelID int, sample Sample) {
	if !perf_metrics_setting.GetSetting().Enabled || channelID <= 0 || sample.Model == "" {
		return
	}
	key := channelBucketKey{channelModel{channelID, sample.Model}, bucketStart(time.Now().Unix())}
	actual, _ := channelBuckets.LoadOrStore(key, &atomicBucket{})
	actual.(*atomicBucket).add(sample)
}

func flushChannelBuckets(ctx context.Context, includeCurrent bool, currentBucket int64) {
	channelBuckets.Range(func(rawKey, value any) bool {
		if ctx.Err() != nil {
			return false
		}
		key := rawKey.(channelBucketKey)
		if !includeCurrent && key.bucketTs >= currentBucket {
			return true
		}
		bucket := value.(*atomicBucket)
		drained := bucket.drain()
		if drained.requestCount > 0 {
			err := model.UpsertChannelPerfMetric(ctx, &model.ChannelPerfMetric{
				ChannelId: key.channelID, ModelName: key.model, BucketTs: key.bucketTs,
				RequestCount: drained.requestCount, SuccessCount: drained.successCount, TotalLatencyMs: drained.totalLatencyMs,
				TtftSumMs: drained.ttftSumMs, TtftCount: drained.ttftCount,
				OutputTokens: drained.outputTokens, GenerationMs: drained.generationMs,
				InputTokens: drained.inputTokens, CachedTokens: drained.cachedTokens,
			})
			if err != nil {
				bucket.addCounters(drained)
				common.SysError(common.LogText("failed to flush channel perf metric bucket channel=%d model=%s bucket=%d: %s", key.channelID, key.model, key.bucketTs, err.Error()))
				return true
			}
		}
		if key.bucketTs < currentBucket-24*3600 {
			channelBuckets.Delete(rawKey)
		}
		return true
	})
}

// QueryChannelStatus reports every channel and model with samples in the
// window, folded into hours, and the end of the window.
func QueryChannelStatus(hours int) ([]ChannelStatus, int64, error) {
	startTs, endTs := queryWindow(time.Now(), hours)
	rows, err := model.GetChannelPerfMetrics(startTs, endTs)
	if err != nil {
		return nil, 0, err
	}
	hourly := map[channelModel]map[int64]counters{}
	add := func(key channelModel, bucketTs int64, value counters) {
		if value.requestCount == 0 {
			return
		}
		if hourly[key] == nil {
			hourly[key] = map[int64]counters{}
		}
		hourTs := bucketTs - bucketTs%3600
		hour := hourly[key][hourTs]
		hour.add(value)
		hourly[key][hourTs] = hour
	}
	for _, row := range rows {
		add(channelModel{row.ChannelId, row.ModelName}, row.BucketTs, counters{
			requestCount: row.RequestCount, successCount: row.SuccessCount, totalLatencyMs: row.TotalLatencyMs,
			ttftSumMs: row.TtftSumMs, ttftCount: row.TtftCount,
			outputTokens: row.OutputTokens, generationMs: row.GenerationMs,
			inputTokens: row.InputTokens, cachedTokens: row.CachedTokens,
		})
	}
	channelBuckets.Range(func(rawKey, value any) bool {
		key := rawKey.(channelBucketKey)
		if key.bucketTs >= startTs && key.bucketTs <= endTs {
			add(key.channelModel, key.bucketTs, value.(*atomicBucket).snapshot())
		}
		return true
	})
	result := make([]ChannelStatus, 0, len(hourly))
	for key, hours := range hourly {
		total := counters{}
		series := make([]GroupStatusPoint, 0, len(hours))
		for ts, value := range hours {
			total.add(value)
			series = append(series, GroupStatusPoint{
				Ts: ts, RequestCount: value.requestCount, SuccessCount: value.successCount,
				SuccessRate: successRate(value), AvgTtftMs: avg(value.ttftSumMs, value.ttftCount),
				AvgTps: math.Round(avgTps(value)*100) / 100, CacheRate: cacheRate(value),
			})
		}
		slices.SortFunc(series, func(a, b GroupStatusPoint) int { return cmp.Compare(a.Ts, b.Ts) })
		result = append(result, ChannelStatus{
			ChannelID: key.channelID, Model: key.model,
			RequestCount: total.requestCount, SuccessCount: total.successCount,
			SuccessRate: math.Round(successRate(total)*100) / 100, AvgTtftMs: avg(total.ttftSumMs, total.ttftCount),
			AvgTps: math.Round(avgTps(total)*100) / 100, CacheRate: cacheRate(total), Series: series,
		})
	}
	slices.SortFunc(result, func(a, b ChannelStatus) int {
		return cmp.Or(cmp.Compare(a.Model, b.Model), cmp.Compare(a.ChannelID, b.ChannelID))
	})
	return result, endTs, nil
}
