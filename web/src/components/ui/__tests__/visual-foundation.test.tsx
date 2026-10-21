import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Button } from '../button'
import { Card, CardContent, CardTitle } from '../card'
import { Input } from '../input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../table'

afterEach(cleanup)

describe('shared visual foundation', () => {
  it('gives primary buttons and link actions the same hover and pressed feedback', () => {
    render(
      <>
        <Button>Create</Button>
        <Button render={<a href='/keys' />}>Open keys</Button>
      </>
    )
    for (const action of [
      screen.getByRole('button', { name: 'Create' }),
      screen.getByRole('button', { name: 'Open keys' }),
    ]) {
      expect(action).toHaveClass(
        'hover:bg-(--primary-hover)',
        'active:bg-(--primary-active)'
      )
    }
  })

  it('keeps the same control radius for an input and its adjacent action', () => {
    render(
      <>
        <Input aria-label='Model filter' />
        <Button>Search</Button>
      </>
    )
    expect(screen.getByRole('textbox')).toHaveClass('rounded-md', 'h-8')
    expect(screen.getByRole('button')).toHaveClass('rounded-md', 'h-8')
  })

  it('keeps disabled actions inert when tabbing and clicking', async () => {
    const onClick = vi.fn()
    const user = userEvent.setup()
    render(
      <>
        <Button disabled onClick={onClick}>
          Unavailable
        </Button>
        <Button>Available</Button>
      </>
    )
    await user.tab()
    expect(screen.getByRole('button', { name: 'Available' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Unavailable' }))
    expect(onClick).not.toHaveBeenCalled()
  })

  it('keeps validation semantics and the keyboard focus treatment on invalid fields', () => {
    render(
      <Input aria-label='Name' aria-invalid aria-describedby='name-error' />
    )
    const input = screen.getByRole('textbox')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAttribute('aria-describedby', 'name-error')
    expect(input).toHaveClass('focus-visible:ring-2', 'aria-invalid:ring-2')
  })

  it('keeps a multiline card within the shared card radius and title hierarchy', () => {
    render(
      <Card>
        <CardTitle>Usage</CardTitle>
        <CardContent>Long model name with multiple lines</CardContent>
      </Card>
    )
    expect(screen.getByText('Usage')).toHaveClass('font-semibold')
    expect(screen.getByText('Usage').parentElement).toHaveClass('rounded-lg')
    expect(screen.getByText('Usage').parentElement).toHaveClass('ring-border')
  })

  it('gives table rows a compact minimum while allowing taller wrapped content', () => {
    render(
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Model</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Long model name</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    )
    expect(screen.getAllByRole('rowgroup')[1]).toHaveClass('[&>tr]:h-11')
    expect(screen.getByRole('columnheader')).toHaveClass('text-xs')
    expect(screen.getByRole('table')).toHaveClass('tabular-nums')
    expect(screen.getByRole('table')).not.toHaveClass(
      '[&_:is(th,td)_*]:[font-family:inherit]'
    )
  })
})
