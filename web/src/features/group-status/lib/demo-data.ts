import type { GroupStatusResponse } from '../types'

const DEMO_GROUPS = [
  { group: 'standard', baseRate: 99.65, requests: 146 },
  { group: 'premium', baseRate: 98.92, requests: 73 },
  { group: 'enterprise', baseRate: 99.83, requests: 38 },
  { group: 'trial', baseRate: 99.5, requests: 2 },
]

export function createGroupStatusDemoData(hours: number): GroupStatusResponse {
  const now = new Date()
  const windowEnd = Math.floor(now.getTime() / 1000)
  const lastHour = Math.floor(windowEnd / 3600) * 3600
  const groups = DEMO_GROUPS.map((definition, groupIndex) => {
    const series = Array.from({ length: hours }, (_, index) => {
      const hourOffset = hours - index - 1
      const variation = ((index * 13 + groupIndex * 17) % 9) / 100
      const isSparseSample = definition.group === 'trial' && index % 7 === 0
      let requestCount =
        Math.max(1, Math.round(definition.requests / 24)) + ((index * 7) % 4)
      if (definition.group === 'trial') {
        requestCount = isSparseSample ? definition.requests : 0
      }
      const isIncident = groupIndex === 1 && index === hours - 5
      const successRate = isIncident ? 82.4 : definition.baseRate - variation
      const successCount = Math.round((requestCount * successRate) / 100)
      if (requestCount === 0) return null
      return {
        ts: lastHour - hourOffset * 3600,
        request_count: requestCount,
        success_count: successCount,
        success_rate: (successCount / requestCount) * 100,
      }
    }).filter((point) => point !== null)
    const requestCount = series.reduce(
      (sum, point) => sum + point.request_count,
      0
    )
    const successCount = series.reduce(
      (sum, point) => sum + point.success_count,
      0
    )
    return {
      group: definition.group,
      request_count: requestCount,
      success_count: successCount,
      success_rate: (successCount / requestCount) * 100,
      series,
    }
  })
  return {
    success: true,
    data: {
      window_start: windowEnd - hours * 3600,
      window_end: windowEnd,
      groups,
    },
  }
}
