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
import { Link } from '@tanstack/react-router'

import { cn } from '@/lib/utils'

const LINK_CLASS =
  'focus-visible:ring-ring/50 rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2'

/** Model name that opens its page in the model square. */
export function ModelLink(props: { modelName: string; className?: string }) {
  return (
    <Link
      to='/pricing/$modelId'
      params={{ modelId: props.modelName }}
      className={cn(LINK_CLASS, '[overflow-wrap:anywhere]', props.className)}
    >
      {props.modelName}
    </Link>
  )
}

/** Provider name that opens the model square filtered by that provider. */
export function VendorLink(props: { vendor: string; className?: string }) {
  return (
    <Link
      to='/pricing'
      search={{ vendor: props.vendor }}
      className={cn(LINK_CLASS, 'text-muted-foreground', props.className)}
    >
      {props.vendor}
    </Link>
  )
}
