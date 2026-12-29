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

// Sidebar and route metadata of the settings areas. It lives apart from the
// section registries so the app shell (sidebar, route guards) does not pull
// every settings panel into the code that all pages load. Each registry's
// sections must match its entry here (see __tests__/section-nav.test.ts).

export type SettingsAreaNav = {
  basePath: string
  defaultSection: string
  sections: readonly { id: string; titleKey: string }[]
}

export const SITE_NAV = {
  basePath: '/system-settings/site',
  defaultSection: 'system-info',
  sections: [
    { id: 'system-info', titleKey: 'System Information' },
    { id: 'notice', titleKey: 'System Notice' },
    { id: 'header-navigation', titleKey: 'Header navigation' },
    { id: 'sidebar-modules', titleKey: 'Sidebar modules' },
  ],
} as const satisfies SettingsAreaNav

export const AUTH_NAV = {
  basePath: '/system-settings/auth',
  defaultSection: 'basic-auth',
  sections: [
    { id: 'basic-auth', titleKey: 'Basic Authentication' },
    { id: 'oauth', titleKey: 'OAuth Integrations' },
    { id: 'passkey', titleKey: 'Passkey Authentication' },
    { id: 'bot-protection', titleKey: 'Bot Protection' },
    { id: 'custom-oauth', titleKey: 'Custom OAuth' },
  ],
} as const satisfies SettingsAreaNav

export const BILLING_NAV = {
  basePath: '/system-settings/billing',
  defaultSection: 'quota',
  sections: [
    { id: 'quota', titleKey: 'Quota Settings' },
    { id: 'currency', titleKey: 'Currency & Display' },
    { id: 'model-pricing', titleKey: 'Model Pricing' },
    { id: 'group-pricing', titleKey: 'Group Pricing' },
    { id: 'payment', titleKey: 'Payment Gateway' },
    { id: 'checkin', titleKey: 'Check-in Rewards' },
  ],
} as const satisfies SettingsAreaNav

export const MODELS_NAV = {
  basePath: '/system-settings/models',
  defaultSection: 'global',
  sections: [
    { id: 'global', titleKey: 'Global Model Configuration' },
    { id: 'gemini', titleKey: 'Gemini' },
    { id: 'claude', titleKey: 'Claude' },
    { id: 'grok', titleKey: 'Grok' },
    { id: 'model-deployment', titleKey: 'Model Deployment' },
  ],
} as const satisfies SettingsAreaNav

export const POLICY_NAV = {
  basePath: '/system-settings/request-policies',
  defaultSection: 'routing',
  sections: [
    { id: 'routing', titleKey: 'Sessions and retries' },
    { id: 'health', titleKey: 'Channel health' },
  ],
} as const satisfies SettingsAreaNav

export const SECURITY_NAV = {
  basePath: '/system-settings/security',
  defaultSection: 'rate-limit',
  sections: [
    { id: 'rate-limit', titleKey: 'Rate Limiting' },
    { id: 'ssrf', titleKey: 'SSRF Protection' },
    { id: 'token-limits', titleKey: 'Token Limits' },
  ],
} as const satisfies SettingsAreaNav

export const CONTENT_NAV = {
  basePath: '/system-settings/content',
  defaultSection: 'dashboard',
  sections: [
    { id: 'dashboard', titleKey: 'Data Dashboard' },
    { id: 'announcements', titleKey: 'Announcements' },
    { id: 'api-info', titleKey: 'API Addresses' },
    { id: 'faq', titleKey: 'FAQ' },
    { id: 'uptime-kuma', titleKey: 'Uptime Kuma' },
    { id: 'chat', titleKey: 'Chat Presets' },
    { id: 'drawing', titleKey: 'Drawing' },
  ],
} as const satisfies SettingsAreaNav

export const OPERATIONS_NAV = {
  basePath: '/system-settings/operations',
  defaultSection: 'behavior',
  sections: [
    { id: 'behavior', titleKey: 'System Behavior' },
    { id: 'alerts', titleKey: 'Model performance metrics' },
    { id: 'provenance', titleKey: 'Group provenance' },
    { id: 'email', titleKey: 'Email & Notifications' },
    { id: 'worker', titleKey: 'Worker Proxy' },
    { id: 'logs', titleKey: 'Log Maintenance' },
    { id: 'performance', titleKey: 'Performance' },
    { id: 'update-checker', titleKey: 'System maintenance' },
  ],
} as const satisfies SettingsAreaNav

export function isSettingsAreaSection(
  nav: SettingsAreaNav,
  section: string
): boolean {
  return nav.sections.some((item) => item.id === section)
}

export function getSettingsAreaNavItems(
  nav: SettingsAreaNav,
  t: TFunction,
  badges?: Partial<Record<string, string>>
) {
  return nav.sections.map((section) => ({
    title: t(section.titleKey),
    url: `${nav.basePath}/${section.id}`,
    badge: badges?.[section.id],
  }))
}
