import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { Hero } from '../sections/hero'

const statusMock = vi.hoisted(() => ({
  current: {} as Record<string, unknown>,
}))

vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({ status: statusMock.current }),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { to: string; children?: ReactNode }) => (
    <a href={props.to}>{props.children}</a>
  ),
}))

afterEach(() => {
  statusMock.current = {}
})

it('shows the configured server address as a copyable /v1 base URL when the status has one', () => {
  statusMock.current = { server_address: 'https://api.example.test/' }
  render(<Hero />)
  expect(screen.getByTestId('home-base-url')).toHaveTextContent(
    'https://api.example.test/v1'
  )
  expect(
    screen.getByRole('button', { name: 'Copy to clipboard' })
  ).toBeInTheDocument()
})

it('falls back to the page origin for the base URL when no server address is configured', () => {
  render(<Hero />)
  expect(screen.getByTestId('home-base-url')).toHaveTextContent(
    `${window.location.origin}/v1`
  )
})
