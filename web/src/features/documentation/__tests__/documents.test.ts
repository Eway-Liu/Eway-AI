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
import { existsSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { DOCUMENTS } from '../documents'
import { splitChapters } from '../lib/chapters'

describe('documents', () => {
  it('references only screenshots that ship in public/', () => {
    const images = DOCUMENTS.flatMap((entry) => [
      ...entry.content.matchAll(/!\[.*?\]\((\/.*?)\)/g),
    ]).map((match) => match[1])

    expect(images.length).toBeGreaterThan(0)
    expect(
      images.filter((image) => !existsSync(path.resolve(`public${image}`)))
    ).toEqual([])
  })

  it('does not start a chapter at a comment inside a code block', () => {
    const content = '# Setup\n\n```bash\n# install\nnpm i\n```\n\n# Use\n'

    const chapters = splitChapters(content)

    expect(chapters.map((chapter) => chapter.title)).toEqual(['Setup', 'Use'])
    expect(chapters.map((chapter) => chapter.text).join('')).toBe(content)
  })

  it('uses second-level headings when the only first-level one is the title', () => {
    const chapters = splitChapters(
      '# Agents\n\nIntro\n\n## `claude`\n\n## Codex'
    )

    expect(chapters.map((chapter) => chapter.title)).toEqual([
      '',
      'claude',
      'Codex',
    ])
    expect(chapters[0].text).toContain('Intro')
  })
})
