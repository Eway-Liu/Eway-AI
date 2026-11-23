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
import { queryOptions } from '@tanstack/react-query'

import { api } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

export type ImageParameters = {
  sizes: string[]
  qualities: string[]
}

export function imageGenerationModelsOptions(userId: number | undefined) {
  return queryOptions({
    queryKey: ['image-generation-models', userId],
    queryFn: async ({ signal }) => {
      const response = await api.get('/pg/images/models', {
        signal,
        skipErrorHandler: true,
      })
      const catalog = requireServerSuccess<{
        data?: string[]
        parameters?: Record<string, ImageParameters>
      }>(response.data)
      return {
        models: catalog.data ?? [],
        parameters: catalog.parameters ?? {},
      }
    },
    meta: { errorToast: false },
  })
}

type ImagePayload = { b64_json?: string; url?: string }

export type ImageGenerationInput = {
  model: string
  prompt: string
  size?: string
  quality?: string
}

export async function generateImage(input: ImageGenerationInput) {
  const response = await api.post<{
    data?: ImagePayload | ImagePayload[]
  }>('/pg/images/generations', input, {
    singleUseAuthorization: true,
    timeout: 180_000,
  })

  const payloads = Array.isArray(response.data.data)
    ? response.data.data
    : [response.data.data]

  // Some compatible upstreams return a URL and base64 in separate entries.
  const base64 = payloads.find((payload) => payload?.b64_json)?.b64_json
  if (base64) {
    let format = 'png'
    if (base64.startsWith('/9j/')) format = 'jpeg'
    if (base64.startsWith('UklGR')) format = 'webp'
    return `data:image/${format};base64,${base64}`
  }

  for (const payload of payloads) {
    if (!payload?.url) continue
    try {
      const url = new URL(payload.url)
      if (
        ['https:', 'http:'].includes(url.protocol) &&
        !url.username &&
        !url.password
      ) {
        return url.href
      }
    } catch {
      // Continue to any other image payload.
    }
  }
  return null
}
