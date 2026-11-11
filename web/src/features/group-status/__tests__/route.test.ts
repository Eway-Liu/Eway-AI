import { describe, expect, it } from 'vitest'

import { Route } from '@/routes/_authenticated/group-status'

describe('group status route search', () => {
  it('enables demo data for recognized query representations', () => {
    for (const demo of [1, '1', true]) {
      const search = Route.options.validateSearch?.({ demo })

      expect(search).toEqual({ demo: true })
    }
  })
})
