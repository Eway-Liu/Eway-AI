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
import { DomTooltipHandler } from '@visactor/vchart'
import { afterEach, describe, expect, test, vi } from 'vitest'

import type { QuotaDataItem } from '@/features/dashboard/types'

import { processChartData } from '../charts'

// VChart only enables its DOM tooltip when the environment has a 2D canvas,
// which jsdom lacks. The check runs once, when VChart is imported.
vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = (() => ({
    isPointInPath: () => false,
    isPointInStroke: () => false,
  })) as unknown as HTMLCanvasElement['getContext']
})

// Names that users enter must be rendered as text in tooltip titles.
class TitleRenderingTooltipHandler extends DomTooltipHandler {
  renderLabel(value: string): HTMLElement {
    this._component = {
      getSpec: () => ({ className: 'vchart-tooltip-test' }),
    } as unknown as typeof this._component
    this._domStyle = {
      panel: {},
      row: {},
      title: {},
      shape: {},
      key: {},
      value: {},
    }
    this.initRootDom()
    this._updateDomStringByCol({
      title: { value: 'Usage' },
      content: [{ key: value, value: '1' }],
    })
    return this.getRootDom()
  }
}

const markupName = '<b>token</b>'

const row: QuotaDataItem = {
  created_at: 1791676800,
  user_id: 1,
  username: 'alice',
  model_name: markupName,
  quota: 100,
  token_used: 40,
  count: 2,
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('dashboard chart tooltip', () => {
  test('renders an HTML model name in the tooltip as text', () => {
    const spec = processChartData([row]).spec_line
    const datum = spec.data[0].values[0]
    const lines = spec.tooltip.dimension.updateContent([
      { key: markupName, value: 100, datum },
    ])
    const label = lines.find((line: { key: string }) => line.key === markupName)
    expect(label).toBeDefined()

    const root = new TitleRenderingTooltipHandler().renderLabel(label.key)

    expect(root.querySelector('b')).toBeNull()
    expect(root.textContent).toContain(markupName)
  })
})
