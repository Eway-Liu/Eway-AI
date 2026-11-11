import { api } from '@/lib/api'

import type { GroupStatusResponse } from './types'

export async function getGroupStatus(
  hours: number
): Promise<GroupStatusResponse> {
  const res = await api.get<GroupStatusResponse>('/api/group-status', {
    params: { hours },
  })
  return res.data
}
