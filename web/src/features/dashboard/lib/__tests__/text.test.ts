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
import { expect, it } from 'vitest'

import { getPreviewLines } from '../text'

it.each([
  ['## Title\n\n**Bold** and `code`', ['Title', 'Bold and code']],
  ['* one\n+ two\n1. three', ['• one', '• two', '1. three']],
  ['<p>First</p><p>Second<br/>Third</p>', ['First', 'Second', 'Third']],
  ['See [the guide](https://example.com/a)', ['See the guide']],
  ['above\n\n---\n\n> quoted', ['above', 'quoted']],
  ['use model_name_x', ['use model_name_x']],
  ['  \n ', []],
])('turns %j into the lines %j', (content, lines) => {
  expect(getPreviewLines(content)).toEqual(lines)
})
