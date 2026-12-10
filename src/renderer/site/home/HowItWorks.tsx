import type { ReactNode } from 'react';
import { IconArrowRightLine, IconArrowRightUpLine, IconComputerLine, IconGlobalLine, IconServerLine, IconShieldCheckLine } from '@/components/foundations/icons/icons';
import { StatusDot } from '@/components/base/badges/status-dot';
import { LinkButton } from '@/components/base/buttons/link-button';
import { cx } from '@/utils/cx';
import { useT } from '../../i18n';
import { CopyCommand } from './CopyCommand';
import { backendRepository, cardSurface, Eyebrow, sectionLede, sectionTitle, sectionWidth } from './ui';

/** Desktop and Web both reach the one backend; drawn with BoardUI tiles and hairlines. */
function ConnectionMap() {
  const t = useT();
  const client = cx(cardSurface, 'flex h-11 flex-1 items-center justify-center gap-2 rounded-xl text-body-2-medium text-text-secondary');
  return (
    <div role="group" aria-label={t('site.how.mapLabel')} className="mt-8 w-full max-w-72">
      <div className="flex gap-3">
        <span className={client}><IconComputerLine size={18} aria-hidden /> Desktop</span>
        <span className={client}><IconGlobalLine size={18} aria-hidden /> Web</span>
      </div>
      <div aria-hidden className="relative mx-auto h-7 w-1/2">
        <span className="absolute inset-x-0 top-0 h-3.5 rounded-b-md border-x border-b border-border-button-hover" />
        <span className="absolute bottom-0 left-1/2 h-3.5 w-px bg-border-button-hover" />
      </div>
      <div className={cx(cardSurface, 'flex items-center gap-3 rounded-xl p-3')}>
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-background-secondary-default text-foreground-icon-primary"><IconServerLine size={20} aria-hidden /></span>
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
            <LinkButton href="/app" size="small" trailingIcon={IconArrowRightLine}>{t('site.how.step3.link')}</LinkButton>
          </Step>
        </ol>
      </div>
    </section>
  );
}
