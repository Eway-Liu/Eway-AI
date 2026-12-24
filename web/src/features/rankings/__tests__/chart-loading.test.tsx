/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'

import { ModelsSection } from '../components/models-section'

const chartFile = vi.hoisted(() => {
  let resolve = () => {}
  const promise = new Promise<void>((done) => {
    resolve = done
  })
  return { promise, resolve }
})
vi.mock('@visactor/react-vchart', async () => {
  await chartFile.promise
  return { VChart: () => <canvas data-testid='chart' /> }
})

it('shows the ranking table while the chart file is still downloading', async () => {
  const rootRoute = createRootRoute({
    component: () => (
      <ModelsSection
        period='week'
        history={{
          models: [{ name: 'gpt-test', vendor: 'OpenAI', total: 1000 }],
          points: [
            {
              ts: '2026-12-24',
              label: 'Dec 24',
              model: 'gpt-test',
              vendor: 'OpenAI',
              tokens: 1000,
            },
          ],
          buckets: 1,
        }}
        rows={[
          {
            rank: 1,
            model_name: 'gpt-test',
            vendor: 'OpenAI',
            category: 'all',
            total_tokens: 1000,
            share: 1,
            growth_pct: 0,
          },
        ]}
      />
    ),
  })
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  render(<RouterProvider router={router} />)

  expect(
    await screen.findByRole('link', { name: 'gpt-test' })
  ).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Top Models' })).toBeInTheDocument()
  expect(screen.queryByTestId('chart')).not.toBeInTheDocument()

  await act(async () => chartFile.resolve())

  expect(await screen.findByTestId('chart')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'gpt-test' })).toBeInTheDocument()
})
