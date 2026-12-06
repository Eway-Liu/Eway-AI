import { createFileRoute, redirect } from '@tanstack/react-router'

// Group status now lives on the overview page; keep old links working.
export const Route = createFileRoute('/_authenticated/group-status')({
  beforeLoad: () => {
    throw redirect({
      to: '/dashboard/$section',
      params: { section: 'overview' },
    })
  },
})
