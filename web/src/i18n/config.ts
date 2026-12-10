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
import i18n, { type BackendModule, type ResourceLanguage } from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'

import { convertDetectedLanguage } from './languages'

// Each locale is its own async chunk: a visitor downloads only the language
// in use instead of all seven (several MB) inside the main bundle.
const LOCALE_LOADERS: Record<
  string,
  () => Promise<{ default: { translation: ResourceLanguage } }>
> = {
  en: () => import('./locales/en.json'),
  zhCN: () => import('./locales/zh.json'),
  fr: () => import('./locales/fr.json'),
  ru: () => import('./locales/ru.json'),
  ja: () => import('./locales/ja.json'),
  vi: () => import('./locales/vi.json'),
  zhTW: () => import('./locales/zh-TW.json'),
}

const SUPPORTED_LANGUAGES = Object.keys(LOCALE_LOADERS)

const localeBackend: BackendModule = {
  type: 'backend',
  init: () => {},
  // A two-argument read may return a promise; i18next resolves it itself.
  read: async (language: string, _namespace: string) => {
    const load = LOCALE_LOADERS[language]
    if (!load) return {}
    const module = await load()
    return module.default.translation
  },
}

/** Resolves once the active language's translations are loaded. */
export const i18nReady = i18n
  .use(localeBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    // Every locale file carries every key (`bun run i18n:sync`), so a
    // supported language needs no fallback download; an unsupported detected
    // language falls back to Simplified Chinese, the site's default.
    fallbackLng: (code) =>
      code && SUPPORTED_LANGUAGES.includes(code) ? [] : ['zhCN'],
    supportedLngs: SUPPORTED_LANGUAGES,
    load: 'currentOnly',
    nsSeparator: false, // Allow literal colons in keys (e.g., URLs, labels)
    debug: import.meta.env.DEV,
    interpolation: {
      escapeValue: false, // not needed for react as it escapes by default
    },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage'],
      // Browsers report `zh-CN`/`zh-TW`/`zh`; map them onto our `zhCN`/`zhTW`
      // codes (non-Chinese codes pass through for normal supportedLngs matching).
      convertDetectedLanguage,
    },
  })

export default i18n
