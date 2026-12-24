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
import { lexer } from 'marked'

export type Chapter = {
  id: string
  /** Empty for text that comes before the first chapter heading. */
  title: string
  text: string
}

/**
 * Splits a document at its chapter headings: `#`, or `##` when the only `#` is
 * the title of the whole document.
 */
export function splitChapters(content: string): Chapter[] {
  const tokens = lexer(content)
  const topHeadings = tokens.filter(
    (token) => token.type === 'heading' && token.depth === 1
  )
  const chapterDepth = topHeadings.length > 1 ? 1 : 2

  const chapters: Chapter[] = []
  for (const token of tokens) {
    const startsChapter =
      token.type === 'heading' && token.depth === chapterDepth
    if (startsChapter || chapters.length === 0) {
      chapters.push({
        id: `chapter-${chapters.length + 1}`,
        title: startsChapter ? token.text.replaceAll(/[`*]/g, '') : '',
        text: '',
      })
    }
    const chapter = chapters.at(-1)
    if (chapter) chapter.text += token.raw
  }
  return chapters
}
