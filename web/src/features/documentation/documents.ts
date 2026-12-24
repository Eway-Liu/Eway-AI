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
import tutorial from './content/使用教程.md?raw'

export type DocumentEntry = {
  slug: string
  /** English i18n key of the name shown in the document list. */
  titleKey: string
  content: string
}

/**
 * Every document on the page, in list order; the first one opens by default.
 * To add one, put its markdown in `content/` and add a line here.
 */
export const DOCUMENTS: DocumentEntry[] = [
  { slug: 'tutorial', titleKey: 'Tutorial', content: tutorial },
]
