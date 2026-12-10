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
import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'

import {
  AUTH_DEFAULT_SECTION,
  getAuthSectionNavItems,
} from '../auth/section-registry'
import {
  BILLING_DEFAULT_SECTION,
  getBillingSectionNavItems,
} from '../billing/section-registry'
import {
  CONTENT_DEFAULT_SECTION,
  getContentSectionNavItems,
} from '../content/section-registry'
import {
  getModelsSectionNavItems,
  MODELS_DEFAULT_SECTION,
} from '../models/section-registry'
import {
  getOperationsSectionNavItems,
  OPERATIONS_DEFAULT_SECTION,
} from '../operations/section-registry'
import { getPolicySectionNavItems } from '../request-policies/section-registry'
import {
  AUTH_NAV,
  BILLING_NAV,
  CONTENT_NAV,
  getSettingsAreaNavItems,
  MODELS_NAV,
  OPERATIONS_NAV,
  POLICY_NAV,
  SECURITY_NAV,
  SITE_NAV,
  type SettingsAreaNav,
} from '../section-nav'
import {
  getSecuritySectionNavItems,
  SECURITY_DEFAULT_SECTION,
} from '../security/section-registry'
import {
  getSiteSectionNavItems,
  SITE_DEFAULT_SECTION,
} from '../site/section-registry'

const keyAsText = ((key: string) => key) as unknown as TFunction

type RegistryNavItems = (
  t: TFunction
) => { title: string; url: string; badge?: string }[]

const AREAS: [string, SettingsAreaNav, RegistryNavItems, string][] = [
  ['site', SITE_NAV, getSiteSectionNavItems, SITE_DEFAULT_SECTION],
  ['auth', AUTH_NAV, getAuthSectionNavItems, AUTH_DEFAULT_SECTION],
  ['billing', BILLING_NAV, getBillingSectionNavItems, BILLING_DEFAULT_SECTION],
  ['models', MODELS_NAV, getModelsSectionNavItems, MODELS_DEFAULT_SECTION],
  ['request-policies', POLICY_NAV, getPolicySectionNavItems, 'routing'],
  [
    'security',
    SECURITY_NAV,
    getSecuritySectionNavItems,
    SECURITY_DEFAULT_SECTION,
  ],
  ['content', CONTENT_NAV, getContentSectionNavItems, CONTENT_DEFAULT_SECTION],
  [
    'operations',
    OPERATIONS_NAV,
    getOperationsSectionNavItems,
    OPERATIONS_DEFAULT_SECTION,
  ],
]

describe('settings sidebar metadata', () => {
  it.each(AREAS)(
    'lists the same %s sections, titles and links as the registry',
    (_area, nav, registryNavItems, registryDefault) => {
      expect(getSettingsAreaNavItems(nav, keyAsText)).toEqual(
        registryNavItems(keyAsText)
      )
      expect(nav.defaultSection).toBe(registryDefault)
    }
  )
})
