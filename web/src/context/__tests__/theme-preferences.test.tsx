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
import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ThemeSwitch } from '@/components/theme-switch'
import { ThemeProvider, useTheme } from '@/context/theme-provider'
import { initializeFrontendCache } from '@/lib/frontend-cache'

let systemDark = false
const listeners = new Set<() => void>()
function SystemChange(dark: boolean) {
  systemDark = dark
  listeners.forEach((listener) => listener())
}
function Mode() {
  const theme = useTheme()
  return <output aria-label='Theme mode'>{theme.theme}</output>
}
function Fixture() {
  return (
    <ThemeProvider>
      <ThemeSwitch />
      <Mode />
    </ThemeProvider>
  )
}

beforeEach(() => {
  localStorage.clear()
  systemDark = false
  listeners.clear()
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    get matches() {
      return systemDark
    },
    media: query,
    onchange: null,
    addListener: (listener: () => void) => listeners.add(listener),
    removeListener: (listener: () => void) => listeners.delete(listener),
    addEventListener: (
      _type: string,
      listener: EventListenerOrEventListenerObject
    ) => listeners.add(listener as () => void),
    removeEventListener: (
      _type: string,
      listener: EventListenerOrEventListenerObject
    ) => listeners.delete(listener as () => void),
    dispatchEvent: () => true,
  }))
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
  listeners.clear()
  document.documentElement.className = ''
  document.documentElement.style.colorScheme = ''
  document.body.removeAttribute('data-theme-preset')
})

describe('light, dark and system modes', () => {
  it('offers exactly three mutually exclusive modes', async () => {
    render(<Fixture />)
    await userEvent.click(screen.getByRole('button', { name: 'Toggle theme' }))
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(3)
    expect(
      screen.getByRole('menuitemradio', { name: 'Follow system' })
    ).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText('Theme preset')).not.toBeInTheDocument()
  })

  it('removes obsolete style preferences while preserving the saved mode and unrelated data', () => {
    const obsolete = ['preset', 'font', 'radius', 'scale', 'content-layout']
    for (const key of obsolete) {
      localStorage.setItem(`newapi:theme:v1:${key}`, 'old')
    }
    localStorage.setItem('newapi:theme:v1:mode', 'dark')
    localStorage.setItem('unrelated-preference', 'keep')
    document.body.setAttribute('data-theme-preset', 'rose-garden')
    document.documentElement.classList.add('font-manrope')
    render(<Fixture />)
    expect(document.documentElement).toHaveClass('dark')
    expect(document.documentElement).not.toHaveClass('font-manrope')
    expect(document.body).not.toHaveAttribute('data-theme-preset')
    for (const key of obsolete) {
      expect(localStorage.getItem(`newapi:theme:v1:${key}`)).toBeNull()
    }
    expect(localStorage.getItem('newapi:theme:v1:mode')).toBe('dark')
    expect(localStorage.getItem('unrelated-preference')).toBe('keep')
  })

  it('follows system changes and updates native control color scheme', () => {
    render(<Fixture />)
    expect(document.documentElement).toHaveClass('light')
    act(() => SystemChange(true))
    expect(document.documentElement).toHaveClass('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
    act(() => SystemChange(false))
    expect(document.documentElement).toHaveClass('light')
    expect(document.documentElement.style.colorScheme).toBe('light')
  })

  it('restores an explicit mode after remounting and ignores system changes', async () => {
    const user = userEvent.setup()
    const first = render(<Fixture />)
    await user.click(screen.getByRole('button', { name: 'Toggle theme' }))
    await user.click(screen.getByRole('menuitemradio', { name: 'Dark' }))
    first.unmount()
    render(<Fixture />)
    expect(screen.getByLabelText('Theme mode')).toHaveTextContent('dark')
    expect(localStorage.getItem('newapi:theme:v1:mode')).toBe('dark')
    SystemChange(false)
    expect(document.documentElement).toHaveClass('dark')
  })

  it.each(['', 'unknown'])(
    'falls back to system for the invalid stored mode %j',
    (value) => {
      localStorage.setItem('newapi:theme:v1:mode', value)
      systemDark = true
      render(<Fixture />)
      expect(screen.getByLabelText('Theme mode')).toHaveTextContent('system')
      expect(document.documentElement).toHaveClass('dark')
    }
  )

  it('keeps mode selection usable when storage is unavailable', async () => {
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('unavailable')
    })
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('unavailable')
    })
    vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new Error('unavailable')
    })
    render(<Fixture />)
    await userEvent.click(screen.getByRole('button', { name: 'Toggle theme' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Dark' }))
    expect(document.documentElement).toHaveClass('dark')
  })

  it('retains the mode during frontend cache initialization', () => {
    localStorage.setItem('newapi:theme:v1:mode', 'dark')
    initializeFrontendCache()
    render(<Fixture />)
    expect(document.documentElement).toHaveClass('dark')
    expect(localStorage.getItem('newapi:theme:v1:mode')).toBe('dark')
  })
})
