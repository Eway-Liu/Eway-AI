import { api } from '@/lib/api'

import type { GroupStatusResponse, ProvenanceResponse } from './types'

export async function getGroupStatus(
  hours: number
): Promise<GroupStatusResponse> {
  const res = await api.get<GroupStatusResponse>('/api/group-status', {
    params: { hours },
  })
  return res.data
}

export async function getGroupProvenance(): Promise<ProvenanceResponse> {
  const res = await api.get<ProvenanceResponse>('/api/group-status/provenance')
  return res.data
}
