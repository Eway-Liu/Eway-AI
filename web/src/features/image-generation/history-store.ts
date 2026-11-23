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
import { nanoid } from 'nanoid'

import type { ImageGenerationInput } from './api'
import { loadImageBlob } from './image-file'

export type ImageHistoryEntry = ImageGenerationInput & {
  id: string
  userId: number
  createdAt: number
  image: Blob
}

const storeName = 'images'
const userIndex = 'by-user'

async function withImageStore<T>(
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('newapi:image-generation-history', 1)
    open.addEventListener('upgradeneeded', () => {
      const store = open.result.createObjectStore(storeName, {
        keyPath: ['userId', 'id'],
      })
      store.createIndex(userIndex, 'userId')
    })
    open.addEventListener('success', () => resolve(open.result))
    open.addEventListener('error', () => reject(open.error))
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode)
      const operation = request(transaction.objectStore(storeName))
      transaction.addEventListener('complete', () => resolve(operation.result))
      transaction.addEventListener('abort', () => reject(transaction.error))
    })
  } finally {
    database.close()
  }
}

export const imageHistoryQueryKey = (userId: number) =>
  ['image-generation-history', userId] as const

export async function listImageHistory(userId: number) {
  const entries = await withImageStore<ImageHistoryEntry[]>(
    'readonly',
    (store) => store.index(userIndex).getAll(userId)
  )
  return entries.sort((a, b) => b.createdAt - a.createdAt)
}

export async function saveImageHistory(
  userId: number,
  input: ImageGenerationInput,
  src: string
) {
  const createdAt = Date.now()
  const { blob } = await loadImageBlob(src, AbortSignal.timeout(20_000))
  const entry: ImageHistoryEntry = {
    ...input,
    id: nanoid(),
    userId,
    createdAt,
    image: blob,
  }
  await withImageStore('readwrite', (store) => store.add(entry))
}

export async function deleteImageHistory(userId: number, id: string) {
  await withImageStore('readwrite', (store) => store.delete([userId, id]))
}
