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
  complexities?: string[]
  backgrounds?: string[]
  output_formats?: string[]
  max_references?: number
  max_reference_bytes?: number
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

export type ImageSettings = {
  size?: string
  quality?: string
  complexity?: string
  background?: string
  output_format?: string
}

export type ImageGenerationInput = ImageSettings & {
  model: string
  prompt: string
}

export function supportedImageSettings(
  options: ImageParameters | undefined,
  settings: ImageSettings
): ImageSettings {
  const result: ImageSettings = {}
  if (!options) return result
  const choices = [
    ['size', options.sizes],
    ['quality', options.qualities],
    ['complexity', options.complexities],
    ['background', options.backgrounds],
    ['output_format', options.output_formats],
  ] as const
  for (const [field, allowed] of choices) {
    const value = settings[field]
    if (value && value !== 'auto' && allowed?.includes(value)) {
      result[field] = value
    }
  }
  if (result.background === 'transparent' && result.output_format === 'jpeg') {
    delete result.output_format
  }
  return result
}

function encodeReference(file: File): Promise<{ image_url: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () =>
      resolve({ image_url: String(reader.result) })
    )
    reader.addEventListener('error', () => reject(reader.error))
    reader.readAsDataURL(file)
  })
}

export async function generateImage({
  references,
  ...input
}: ImageGenerationInput & { references: File[] }) {
  const images = references.length
    ? await Promise.all(references.map(encodeReference))
    : undefined
  const response = await api.post<{
    data?: ImagePayload | ImagePayload[]
  }>('/pg/images/generations', images ? { ...input, images } : input, {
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
