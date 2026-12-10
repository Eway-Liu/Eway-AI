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
import { afterEach, describe, expect, it } from 'vitest'

import { Route } from '@/routes/_authenticated/dashboard/$section'
import { useAuthStore } from '@/stores/auth-store'

type SectionBeforeLoad = (context: {
  params: { section: string }
}) => Promise<void>
const beforeLoad = Route.options.beforeLoad as unknown as SectionBeforeLoad

function signInAs(role: number) {
  useAuthStore.getState().auth.setUser({ id: 1, username: 'someone', role })
}

async function redirectTarget(section: string) {
  try {
    await beforeLoad({ params: { section } })
    return null
  } catch (error) {
    return (error as { options?: { params?: { section?: string } } }).options
      ?.params?.section
  }
}

afterEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true)
})

describe('user analytics route', () => {
  it('sends a regular user who opens it back to the overview', async () => {
    signInAs(1)
    expect(await redirectTarget('users')).toBe('overview')
  })

  it('opens for an administrator', async () => {
    signInAs(10)
    expect(await redirectTarget('users')).toBeNull()
  })

  it('sends the retired model analytics address to the overview', async () => {
    signInAs(10)
    expect(await redirectTarget('models')).toBe('overview')
  })
})
