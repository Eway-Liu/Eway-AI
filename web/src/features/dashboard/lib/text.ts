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
/**
 * The non-empty lines of an announcement as plain text, without its HTML tags
 * and Markdown marks, for a preview that breaks where the author did.
 */
export function getPreviewLines(content: string): string[] {
  return content
    .replaceAll(/<br\s*\/?>|<\/(?:p|div|li|h[1-6])>/gi, '\n')
    .replaceAll(/<[^>]*>/g, '')
    .replaceAll(/!?\[([^\]]*)\]\([^)]*\)/g, '$1') // Links and images
    .split('\n')
    .map((line) =>
      line
        .trim()
        .replace(/^(?:[-*_]\s*){3,}$/, '') // Horizontal rules
        .replace(/^(?:#{1,6}|>)\s+/, '')
        .replace(/^[-*+]\s+/, '• ')
        .replaceAll(/[*`]|__/g, '')
        .trim()
    )
    .filter(Boolean)
}
