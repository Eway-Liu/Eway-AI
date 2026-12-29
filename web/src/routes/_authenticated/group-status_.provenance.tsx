import { createFileRoute } from '@tanstack/react-router'

import { GroupProvenancePage } from '@/features/group-status/provenance'

export const Route = createFileRoute(
  '/_authenticated/group-status_/provenance'
)({
  component: GroupProvenancePage,
})
