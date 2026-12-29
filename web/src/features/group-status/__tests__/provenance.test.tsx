import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'

import { GroupStatusPanel } from '@/features/group-status'
import { GroupProvenancePage } from '@/features/group-status/provenance'
import type { ProvenanceAccount } from '@/features/group-status/types'
import { api } from '@/lib/api'

function account(
  id: number,
  status: string,
  sevenDayPercent?: number
): ProvenanceAccount {
  return {
    id,
    name: `Account ${id}`,
    plan: 'Claude Ultra',
    status,
    email: `u${id}***@gmail.com`,
    banned_today: false,
    created_at: '2026-12-29T04:07:30Z',
    quotas:
      sevenDayPercent === undefined
        ? {}
        : {
            seven_day: {
              percent: sevenDayPercent,
              reset_at: '2027-01-05T04:07:30Z',
            },
          },
  }
}

function group(name: string) {
  return {
    group: name,
    request_count: 0,
    success_count: 0,
    success_rate: null,
    avg_ttft_ms: 0,
    avg_tps: 0,
    cache_rate: null,
    series: [],
  }
}

function renderAt(path: string, respond: (url: string) => unknown) {
  vi.spyOn(api, 'get').mockImplementation(async (url) => ({
    data: respond(url),
  }))
  const root = createRootRoute()
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/group-status',
        component: GroupStatusPanel,
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/group-status/provenance',
        component: GroupProvenancePage,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>
  )
}

function provenance(accounts: ProvenanceAccount[], stale = false) {
  return {
    success: true,
    data: {
      group: 'Claude-Pro',
      accounts_at: '2026-12-29T05:12:27Z',
      stale,
      summary: { total: 678, normal: 91, limited: 16, banned: 571 },
      ban_stats: { today_banned: 174, today_rate: 25.6637 },
      accounts,
    },
  }
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('links to provenance only from the group the server names', async () => {
  renderAt('/group-status', () => ({
    success: true,
    data: {
      window_start: 0,
      window_end: 1_700_000_000,
      groups: [group('GPT'), group('Claude-Pro')],
      provenance_group: 'Claude-Pro',
    },
  }))

  const links = await screen.findAllByRole('button', { name: 'Provenance' })

  expect(links).toHaveLength(1)
  expect(links[0]).toHaveAttribute('href', '/group-status/provenance')
  expect(links[0].parentElement).toHaveTextContent('Claude-Pro')
})

it('shows the pool totals and lists accounts in service before banned ones', async () => {
  renderAt('/group-status/provenance', () =>
    provenance([
      account(3, 'banned'),
      account(2, 'limited', 100),
      account(1, 'normal', 12.74),
    ])
  )

  const names = await screen.findAllByText(/^Account \d$/)

  expect(names.map((name) => name.textContent)).toEqual([
    'Account 1',
    'Account 2',
    'Account 3',
  ])
  expect(screen.getByText('678')).toBeVisible()
  expect(screen.getByText('174 (25.66%)')).toBeVisible()
  expect(screen.getByText('12.7%')).toBeVisible()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

it.each([
  ['Claude Pro', true],
  ['Claude Max', false],
  ['Claude Ultra', false],
])(
  'names the %s subscription and shows its 5-hour quota: %s',
  async (plan, shown) => {
    const limited = account(1, 'limited', 18)
    limited.plan = plan
    limited.quotas = {
      ...limited.quotas,
      five_hour: { percent: 100, reset_at: '2026-12-29T06:54:06Z' },
    }
    renderAt('/group-status/provenance', () => provenance([limited]))

    expect(await screen.findByText(plan)).toBeVisible()
    expect(screen.getByText('Subscription type')).toBeVisible()
    expect(screen.getByText('7 days')).toBeVisible()
    expect(screen.queryAllByText('5 hours')).toHaveLength(shown ? 1 : 0)
  }
)

it('narrows the list to a searched email', async () => {
  renderAt('/group-status/provenance', () =>
    provenance([account(1, 'normal'), account(2, 'normal')])
  )
  await screen.findByText('Account 1')

  await userEvent.type(
    screen.getByPlaceholderText('Search accounts or emails'),
    'u2*'
  )

  expect(await screen.findByText('Account 2')).toBeVisible()
  expect(screen.queryByText('Account 1')).not.toBeInTheDocument()
})

it('says so when the list is an earlier one', async () => {
  renderAt('/group-status/provenance', () =>
    provenance([account(1, 'normal')], true)
  )

  expect(await screen.findByRole('status')).toHaveTextContent(
    'The latest data could not be loaded.'
  )
})

it('offers a retry when nothing could be loaded', async () => {
  renderAt('/group-status/provenance', () => ({
    success: false,
    message: 'Provenance data could not be loaded.',
  }))

  expect(
    await screen.findByText('Provenance data could not be loaded.')
  ).toBeVisible()
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
})
