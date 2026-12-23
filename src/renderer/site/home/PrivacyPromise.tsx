import type { ReactNode } from 'react';
import { IconArrowRightLine } from '@/components/foundations/icons/icons';
import { LinkButton } from '@/components/base/buttons/link-button';
import { useT } from '../../i18n';
import { Eyebrow, sectionLede, sectionTitle, sectionWidth } from './ui';

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 border-t border-separator-border pt-5 first:border-t-0 first:pt-0">
      <dt className="text-headline-semibold text-text-primary">{term}</dt>
      <dd className="text-body-regular text-text-secondary">{children}</dd>
    </div>
  );
}

export function PrivacyPromise() {
  const t = useT();
  return (
    <section id="privacy" aria-labelledby="privacy-heading" className={sectionWidth}>
      <div className="grid gap-12 border-b border-separator-border py-20 md:py-24 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-10 lg:gap-16">
        <div className="flex flex-col items-start gap-4">
          <Eyebrow>{t('site.privacy.label')}</Eyebrow>
          <h2 id="privacy-heading" className={sectionTitle}>{t('site.privacy.title')}</h2>
          <p className={sectionLede}>{t('site.privacy.promise')}</p>
          <LinkButton href="/docs/backend/security" size="small" trailingIcon={IconArrowRightLine}>{t('site.privacy.guide')}</LinkButton>
        </div>
        <dl className="flex flex-col gap-5">
          <Detail term={t('site.privacy.noPublicWeb.title')}>
            {t('site.privacy.noPublicWeb.body')}{' '}
            <LinkButton href={`/docs/desktop/settings#${t('site.webAccess.anchor')}`} size="small" trailingIcon={IconArrowRightLine} className="inline-flex whitespace-normal">{t('site.downloads.webAccessLink')}</LinkButton>
          </Detail>
          <Detail term={t('site.privacy.mesh.title')}>{t('site.privacy.mesh.body')}</Detail>
          <Detail term={t('site.privacy.transport.title')}>{t('site.privacy.transport.body')}</Detail>
          <Detail term={t('site.privacy.source.title')}>
            {t('site.privacy.source.body')}{' '}
            <LinkButton href="#source" size="small" trailingIcon={IconArrowRightLine} className="inline-flex whitespace-normal">{t('site.privacy.source.link')}</LinkButton>
          </Detail>
        </dl>
      </div>
    </section>
  );
}
