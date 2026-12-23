import type { ReactNode } from 'react';
import { IconArrowRightLine, IconArrowRightUpLine, IconComputerLine, IconGlobalLine, IconServerLine, IconShieldCheckLine } from '@/components/foundations/icons/icons';
import { StatusDot } from '@/components/base/badges/status-dot';
import { LinkButton } from '@/components/base/buttons/link-button';
import { cx } from '@/utils/cx';
import { useT } from '../../i18n';
import { CopyCommand } from './CopyCommand';
import { backendRepository, cardSurface, Eyebrow, sectionLede, sectionTitle, sectionWidth } from './ui';

/** Remote browsers reach Desktop's built-in web access; Desktop connects to the backend. */
function ConnectionMap() {
  const t = useT();
  const node = cx(cardSurface, 'flex items-center gap-3 rounded-xl p-3');
  const iconTile = 'grid size-9 shrink-0 place-items-center rounded-lg bg-background-secondary-default text-foreground-icon-primary';
  return (
    <div role="group" aria-label={t('site.how.mapLabel')} className="mt-8 w-full max-w-72">
      <div className={node}>
        <span className={iconTile}><IconGlobalLine size={20} aria-hidden /></span>
        <span className="flex min-w-0 flex-col">
          <span className="text-body-2-medium text-text-primary">{t('site.how.remoteBrowser')}</span>
          <small className="text-caption-1-regular text-text-tertiary">{t('site.how.remoteBrowserSub')}</small>
        </span>
      </div>
      <div aria-hidden className="mx-auto h-4 w-px bg-border-button-hover" />
      <div className={node}>
        <span className={iconTile}><IconComputerLine size={20} aria-hidden /></span>
        <span className="flex min-w-0 flex-col">
          <span className="text-body-2-medium text-text-primary">TodeX Desktop</span>
          <small className="text-caption-1-regular text-text-tertiary">{t('site.how.desktopSub')}</small>
        </span>
      </div>
      <div aria-hidden className="mx-auto h-4 w-px bg-border-button-hover" />
      <div className={node}>
        <span className={iconTile}><IconServerLine size={20} aria-hidden /></span>
        <span className="flex min-w-0 flex-col">
          <span className="text-body-2-medium text-text-primary">{t('site.how.backend')}</span>
          <small className="text-caption-1-regular text-text-tertiary">{t('site.how.backendSub')}</small>
        </span>
        <StatusDot color="green" className="ms-auto" />
      </div>
    </div>
  );
}

function Step({ number, title, body, children }: { number: string; title: string; body: string; children: ReactNode }) {
  return (
    <li className="flex gap-4 p-5 sm:p-6">
      <span className="grid size-8 shrink-0 place-items-center rounded-full border border-border-button-default bg-background-secondary-default font-mono text-caption-1-semibold text-text-secondary">{number}</span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <h3 className="text-headline-semibold text-text-primary">{title}</h3>
        <p className="text-body-regular text-text-secondary">{body}</p>
        <div className="mt-1 w-full">{children}</div>
      </div>
    </li>
  );
}

export function HowItWorks() {
  const t = useT();
  return (
    <section id="how-it-works" aria-labelledby="how-heading" className="border-y border-separator-border bg-background-secondary-default">
      <div className={cx(sectionWidth, 'grid gap-12 py-20 md:py-24 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-10 lg:gap-16')}>
        <div className="flex flex-col items-start gap-4">
          <Eyebrow className="bg-background-primary-default">LOCAL ROOTS. LIMITLESS REACH.</Eyebrow>
          <h2 id="how-heading" className={sectionTitle}>{t('site.how.title1')}<br />{t('site.how.title2')}</h2>
          <p className={sectionLede}>{t('site.how.lede1')}<br />{t('site.how.lede2')}</p>
          <LinkButton href={`${backendRepository}#quick-start`} target="_blank" rel="noreferrer" size="small" trailingIcon={IconArrowRightUpLine}>{t('site.how.guide')}</LinkButton>
          <ConnectionMap />
        </div>
        <ol className={cx(cardSurface, 'divide-y divide-separator-border self-start')}>
          <Step number="01" title={t('site.how.step1.title')} body={t('site.how.step1.body')}>
            <CopyCommand command="todex-agentd tui" label={t('site.how.copy.label')} />
          </Step>
          <Step number="02" title={t('site.how.step2.title')} body={t('site.how.step2.body')}>
            <span className="inline-flex items-center gap-1.5 text-caption-1-medium text-text-tertiary"><IconShieldCheckLine size={14} aria-hidden className="shrink-0" />{t('site.how.step2.note')}</span>
          </Step>
          <Step number="03" title={t('site.how.step3.title')} body={t('site.how.step3.body')}>
            <LinkButton href="#downloads" size="small" trailingIcon={IconArrowRightLine}>{t('site.how.step3.link')}</LinkButton>
          </Step>
        </ol>
      </div>
    </section>
  );
}
