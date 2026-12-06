import { isRedirect } from '@tanstack/react-router'
import { describe, expect, it } from 'vitest'

import { Route } from '@/routes/_authenticated/group-status'

describe('group status route', () => {
  it('redirects old links to the overview page where group status now lives', () => {
    const beforeLoad = Route.options.beforeLoad as () => void
    let thrown: unknown
    try {
      beforeLoad()
    } catch (error) {
      thrown = error
    }

    expect(isRedirect(thrown)).toBe(true)
    expect(
      (thrown as { options: { to: string; params: unknown } }).options
    ).toMatchObject({
      to: '/dashboard/$section',
      params: { section: 'overview' },
    })
  })
})
