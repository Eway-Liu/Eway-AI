import { createFileRoute } from '@tanstack/react-router'

import { GroupStatusPage } from '@/features/group-status'

export const Route = createFileRoute('/_authenticated/group-status')({
  validateSearch: (search: Record<string, unknown>) => ({
    demo: search.demo === true || search.demo === 1 || search.demo === '1',
  }),
  component: GroupStatusRoute,
})

function GroupStatusRoute() {
  const search = Route.useSearch()
  return <GroupStatusPage demo={search.demo} />
}
