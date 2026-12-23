import { useEffect } from 'react';
import '@fontsource-variable/inter';
import { IconArrowDownLine, IconArrowLeftLine, IconArrowRightLine, IconShieldCheckLine } from '@/components/foundations/icons/icons';
import { ButtonLink } from '@/components/base/buttons/button';
import { LinkButton } from '@/components/base/buttons/link-button';
import { cx } from '@/utils/cx';
import { useLocale, useT } from '../i18n';
import { Navigation } from './home/Navigation';
import { SiteFooter } from './home/SiteFooter';
import { cardSurface, Eyebrow, sectionWidth } from './home/ui';

export function WebRetiredPage() {
  const t = useT();
  const locale = useLocale();
  const webAccessGuideHref = `/docs/desktop/settings#${t('site.webAccess.anchor')}`;

  useEffect(() => {
    document.title = t('site.webRetired.metaTitle');
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('site.webRetired.body'));
  }, [t, locale]);

  return (
    <div className="website relative isolate flex min-h-dvh flex-col overflow-clip bg-background-full font-sans text-text-primary antialiased">
      <a href="#main-content" className="absolute top-2.5 left-4 z-50 -translate-y-[150%] rounded-lg border border-border-button-default bg-background-primary-default px-4 py-2.5 text-body-medium shadow-dropdown focus:translate-y-0">{t('site.skip')}</a>
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[40rem] bg-linear-to-b from-background-secondary-default to-transparent" />
      <Navigation basePath="/" />
      <main id="main-content" className={cx(sectionWidth, 'flex flex-1 flex-col items-center justify-center py-14 sm:py-20')}>
        <article className={cx(cardSurface, 'w-full max-w-2xl p-6 sm:p-10')}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Eyebrow>{t('site.webRetired.eyebrow')}</Eyebrow>
            <span aria-hidden className="grid size-11 place-items-center rounded-xl border border-border-button-default bg-background-secondary-default text-accent-600">
              <IconShieldCheckLine size={22} />
            </span>
          </div>
          <h1 className="mt-5 text-display-4-semibold text-balance text-text-primary sm:text-display-3-semibold">
            {t('site.webRetired.title')}
          </h1>
          <p className="mt-4 text-body-regular text-text-secondary sm:text-headline-regular">
            {t('site.webRetired.body')}
          </p>
          <div className="mt-6 rounded-xl border border-separator-border bg-background-secondary-default p-5">
            <h2 className="text-headline-semibold text-text-primary">{t('site.webRetired.howTitle')}</h2>
            <ul className="mt-3 flex list-disc flex-col gap-2 ps-5 text-body-2-regular text-text-secondary">
              <li>{t('site.webRetired.point1')}</li>
              <li>{t('site.webRetired.point2')}</li>
              <li>{t('site.webRetired.point3')}</li>
            </ul>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <ButtonLink href="/#downloads" leadingIcon={IconArrowDownLine}>{t('site.webRetired.downloadDesktop')}</ButtonLink>
            <ButtonLink href={webAccessGuideHref} variant="secondary" trailingIcon={IconArrowRightLine}>{t('site.webRetired.readGuide')}</ButtonLink>
            <LinkButton href="/" variant="secondary" size="small" leadingIcon={IconArrowLeftLine} className="ms-auto max-sm:ms-0">{t('site.webRetired.backHome')}</LinkButton>
          </div>
        </article>
      </main>
      <SiteFooter basePath="/" />
    </div>
  );
}
