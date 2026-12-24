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
import { ChevronDown } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout/components/section-page-layout'
import { RichContent } from '@/components/rich-content'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { DOCUMENTS, type DocumentEntry } from './documents'
import { splitChapters, type Chapter } from './lib/chapters'

type DocumentationProps = {
  /** Slug of the open document; the first one when missing or unknown. */
  slug?: string
  documents?: DocumentEntry[]
}

export function Documentation(props: DocumentationProps) {
  const { t } = useTranslation()
  const documents = props.documents ?? DOCUMENTS
  const current =
    documents.find((entry) => entry.slug === props.slug) ?? documents[0]
  const chapters = useMemo(
    () => splitChapters(current.content),
    [current.content]
  )

  return (
    // A new document starts at the top with the list closed.
    <SectionPageLayout key={current.slug}>
      <SectionPageLayout.Title>{t('User guide')}</SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <div className='grid gap-x-10 gap-y-5 lg:grid-cols-[13rem_minmax(0,1fr)]'>
          <DocumentNav
            documents={documents}
            current={current}
            chapters={chapters}
          />
          <article className='min-w-0'>
            {chapters.map((chapter) => (
              <section
                key={chapter.id}
                id={chapter.id}
                className='mt-12 scroll-mt-2 first:mt-0'
              >
                <RichContent
                  mode='markdown'
                  content={chapter.text}
                  className='prose-neutral dark:prose-invert max-w-4xl'
                />
              </section>
            ))}
          </article>
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

/** All documents, with the chapters of the open one below its name. */
function DocumentNav(props: {
  documents: DocumentEntry[]
  current: DocumentEntry
  chapters: Chapter[]
}) {
  const { t } = useTranslation()
  // Only narrow screens fold the list away; from `lg` it is always visible.
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className='self-start text-sm lg:sticky lg:top-0'>
      <Button
        variant='outline'
        className='w-full justify-between lg:hidden'
        aria-expanded={isOpen}
        aria-controls='document-nav'
        onClick={() => setIsOpen(!isOpen)}
      >
        {t(props.current.titleKey)}
        <ChevronDown
          aria-hidden='true'
          className={cn('transition-transform', isOpen && 'rotate-180')}
        />
      </Button>
      <nav
        id='document-nav'
        aria-label={t('User guide')}
        className={cn('max-lg:mt-2', !isOpen && 'max-lg:hidden')}
      >
        <ul className='space-y-1'>
          {props.documents.map((entry) => {
            const isCurrent = entry.slug === props.current.slug
            return (
              <li key={entry.slug}>
                <Link
                  to='/docs'
                  search={{ doc: entry.slug }}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={cn(
                    'focus-visible:ring-ring/50 block rounded-lg px-3 py-2 outline-none focus-visible:ring-2',
                    isCurrent
                      ? 'bg-muted font-medium'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                  )}
                >
                  {t(entry.titleKey)}
                </Link>
                {isCurrent && (
                  <ul className='my-1 ms-3 border-s'>
                    {props.chapters
                      .filter((chapter) => chapter.title)
                      .map((chapter) => (
                        <li key={chapter.id}>
                          <a
                            href={`#${chapter.id}`}
                            onClick={() => setIsOpen(false)}
                            className='text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 block rounded-md px-3 py-1.5 outline-none focus-visible:ring-2'
                          >
                            {chapter.title}
                          </a>
                        </li>
                      ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
