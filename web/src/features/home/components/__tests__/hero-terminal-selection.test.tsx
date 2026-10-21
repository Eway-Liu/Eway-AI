import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'

import { HeroTerminalDemo } from '../hero-terminal-demo'

it('shows the selected API example with the theme accent and pressed state after choosing it', async () => {
  const user = userEvent.setup()
  render(<HeroTerminalDemo />)
  const claude = screen.getByRole('button', { name: 'Claude' })
  await user.click(claude)
  await waitFor(() => expect(claude).toHaveAttribute('aria-pressed', 'true'))
  expect(claude).toHaveClass(
    'text-primary',
    'border-primary',
    'hover:text-primary'
  )
  expect(screen.getByRole('button', { name: 'Chat' })).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  expect(screen.getByText('/v1/messages')).toBeVisible()
})
