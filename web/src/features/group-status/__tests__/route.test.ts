import assert from 'node:assert/strict'

import { describe, expect, it } from 'vitest'

import { Route } from '@/routes/_authenticated/group-status'

describe('group status route search', () => {
  it('enables demo data for recognized query representations', () => {
    const validateSearch = Route.options.validateSearch
    assert(typeof validateSearch === 'function')

    for (const demo of [1, '1', true]) {
      const search = validateSearch({ demo })

      expect(search).toEqual({ demo: true })
    }
  })
})
