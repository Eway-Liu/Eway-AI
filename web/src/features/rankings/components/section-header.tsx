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
/** Title, one line of context and an optional figure on the right. */
export function SectionHeader(props: {
  title: string
  description: string
  children?: React.ReactNode
}) {
  return (
    <header className='mb-4 flex items-end justify-between gap-6'>
      <div className='min-w-0'>
        <h2 className='text-base font-semibold'>{props.title}</h2>
        <p className='text-muted-foreground mt-0.5 text-sm'>
          {props.description}
        </p>
      </div>
      {props.children}
    </header>
  )
}
