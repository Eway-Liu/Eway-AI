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
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { RiskAcknowledgementDialog } from '../risk-acknowledgement-dialog'

it('retains the focused confirmation field when static instructions are inserted', async () => {
  const user = userEvent.setup()
  const onConfirm = vi.fn()
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    title: 'Confirm operation',
    onConfirm,
    confirmText: 'Confirm',
    requiredTextParts: [
      { type: 'input' as const, text: 'DELETE', placeholder: 'Confirmation' },
    ],
  }
  const { rerender } = render(<RiskAcknowledgementDialog {...props} />)
  const field =
    await screen.findByPlaceholderText<HTMLTextAreaElement>('Confirmation')
  await waitFor(() => expect(field).toHaveFocus())
  await user.type(field, 'DELETE')
  field.setSelectionRange(2, 2)
  rerender(
    <RiskAcknowledgementDialog
      {...props}
      requiredTextParts={[
        { type: 'static', text: 'Operation: ' },
        ...props.requiredTextParts,
      ]}
    />
  )
  expect(screen.getByPlaceholderText('Confirmation')).toHaveFocus()
  expect(screen.getByPlaceholderText('Confirmation')).toHaveValue('DELETE')
  expect(screen.getByPlaceholderText('Confirmation')).toHaveProperty(
    'selectionStart',
    2
  )
  await user.click(screen.getByRole('button', { name: 'Confirm' }))
  expect(onConfirm).toHaveBeenCalledOnce()
})

it('requires each repeated confirmation segment before enabling the action', async () => {
  const user = userEvent.setup()
  const onConfirm = vi.fn()
  render(
    <RiskAcknowledgementDialog
      open
      onOpenChange={vi.fn()}
      title='Confirm operation'
      onConfirm={onConfirm}
      confirmText='Confirm'
      requiredTextParts={[
        { type: 'static', text: ' / ' },
        { type: 'input', text: 'DELETE', placeholder: 'First confirmation' },
        { type: 'static', text: ' / ' },
        { type: 'input', text: 'DELETE', placeholder: 'Second confirmation' },
      ]}
    />
  )
  const action = screen.getByRole('button', { name: 'Confirm' })
  expect(action).toBeDisabled()
  await user.type(screen.getByPlaceholderText('First confirmation'), 'DELETE')
  expect(action).toBeDisabled()
  await user.type(screen.getByPlaceholderText('Second confirmation'), 'DELETE')
  expect(action).toBeEnabled()
  await user.click(action)
  expect(onConfirm).toHaveBeenCalledOnce()
})

it.each([
  { segmented: false, synchronize: fireEvent.compositionEnd },
  { segmented: true, synchronize: fireEvent.blur },
])(
  'accepts committed input when segmented is $segmented',
  ({ segmented, synchronize }) => {
    const requiredText = '确认操作'
    render(
      <RiskAcknowledgementDialog
        open
        onOpenChange={vi.fn()}
        title='Confirm operation'
        onConfirm={vi.fn()}
        confirmText='Confirm'
        requiredText={requiredText}
        inputPlaceholder='Confirmation text'
        requiredTextParts={
          segmented
            ? [
                {
                  type: 'input',
                  text: requiredText,
                  placeholder: 'Confirmation text',
                },
              ]
            : undefined
        }
      />
    )

    const confirm = screen.getByRole('button', { name: 'Confirm' })
    expect(confirm).toBeDisabled()
    synchronize(screen.getByPlaceholderText('Confirmation text'), {
      target: { value: requiredText },
    })
    expect(confirm).toBeEnabled()
  }
)
