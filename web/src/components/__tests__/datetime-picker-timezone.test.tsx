import { fireEvent, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'

import { DateTimePicker } from '../datetime-picker'

test('a timezone-aware picker displays Beijing date and time and converts edits back to the correct instant', () => {
  const onChange = vi.fn()
  render(
    <DateTimePicker
      id='start'
      timeZone='Asia/Shanghai'
      value={new Date('2026-10-15T23:45:00Z')}
      onChange={onChange}
    />
  )
  expect(screen.getByRole('button', { name: '2026-10-16' })).toBeVisible()
  expect(screen.getByLabelText('Time')).toHaveValue('07:45:00')
  fireEvent.change(screen.getByLabelText('Time'), {
    target: { value: '08:30:00' },
  })
  expect(onChange).toHaveBeenLastCalledWith(new Date('2026-10-16T00:30:00Z'))
})
