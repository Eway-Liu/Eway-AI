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
  createRoute,
  createRouter,
  RouterProvider,
  useSearch,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { Documentation } from '..'
import { DOCUMENTS } from '../documents'

const documents = [
  {
    slug: 'first',
    titleKey: 'First guide',
    content: '# A\n\none\n\n# B\n\ntwo',
  },
  { slug: 'agents', titleKey: 'Agent guide', content: '# C\n\n# D' },
]

async function renderDocs(url: string, entries = documents) {
  const root = createRootRoute()
  const docs = createRoute({
    getParentRoute: () => root,
    path: 'docs',
    validateSearch: (search): { doc?: string } => ({
      doc: search.doc as string | undefined,
    }),
    component: function DocsRoute() {
      const search = useSearch({ strict: false }) as { doc?: string }
      return <Documentation slug={search.doc} documents={entries} />
    },
  })
  const router = createRouter({
    routeTree: root.addChildren([docs]),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  await router.load()
  render(<RouterProvider router={router} />)
  return within(screen.getByRole('navigation', { name: 'User guide' }))
}

describe('documentation page', () => {
  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })

  it('renders as a console section without its own public site header', async () => {
    await renderDocs('/docs')

    expect(screen.getByRole('heading', { name: 'User guide' })).toBeVisible()
    // The console shell owns the single main landmark.
    expect(screen.queryByRole('main')).toBeNull()
    expect(screen.queryByRole('banner')).toBeNull()
  })

  it('links every chapter of the shipped tutorial to a section on the page', async () => {
    const nav = await renderDocs('/docs', DOCUMENTS)

    const links = nav
      .getAllByRole('link')
      .filter((link) => link.getAttribute('href')?.startsWith('#'))
    expect(links).toHaveLength(5)
    expect(links[0]).toHaveTextContent('一、创建 API 密钥')
    for (const link of links) {
      const target = link.getAttribute('href')?.slice(1) ?? ''
      expect(document.getElementById(target)).not.toBeNull()
    }
  })

  it('switches documents and shows only the chapters of the open one', async () => {
    const nav = await renderDocs('/docs')
    expect(nav.getByRole('link', { name: 'First guide' })).toHaveAttribute(
      'aria-current',
      'page'
    )

    await userEvent.click(nav.getByRole('link', { name: 'Agent guide' }))

    expect(await screen.findByRole('link', { name: 'C' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'A' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Agent guide' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  it('opens the first document when the address names an unknown one', async () => {
    const nav = await renderDocs('/docs?doc=missing')

    expect(nav.getByRole('link', { name: 'First guide' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  it('folds the list again on narrow screens after a chapter is chosen', async () => {
    const nav = await renderDocs('/docs')
    const toggle = screen.getByRole('button', { name: 'First guide' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(nav.getByRole('link', { name: 'B' }))

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
  })
})
