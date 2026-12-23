import type { ReactNode } from 'react';
import { IconArrowDownLine, IconArrowRightLine, IconArrowRightUpLine, IconCodeSSlashLine, IconCommandLine, IconGitBranchLine, IconShieldCheckLine, IconTerminalBoxLine } from '@/components/foundations/icons/icons';
import { Chip } from '@/components/base/badges/chip';
import { StatusDot } from '@/components/base/badges/status-dot';
import { LinkButton } from '@/components/base/buttons/link-button';
import { Kbd } from '@/components/base/kbd/kbd';
import { cx } from '@/utils/cx';
import { ProviderIcon } from '../../components/ProviderIcon';
import { useT } from '../../i18n';
import brand from '../../assets/brand/t-icon-light.png';
import { backendRepository, cardSurface, Eyebrow, monoLabel, sectionLede, sectionTitle, sectionWidth } from './ui';

const visualFrame = 'relative h-52 overflow-hidden border-b border-separator-border bg-background-secondary-default';
const tile = cx(cardSurface, 'absolute top-1/2 left-1/2 grid place-items-center');

/** A tile on the agents orbit, `x`/`y` px away from the center. */
function OrbitNode({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return <span className={cx(tile, 'size-11 rounded-xl text-foreground-icon-primary')} style={{ transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))` }}>{children}</span>;
}

function AgentsVisual() {
  return (
    <div aria-hidden className={visualFrame}>
      <span className="absolute top-1/2 left-1/2 size-44 -translate-1/2 rounded-full border border-dashed border-border-button-hover" />
      <span className="absolute top-1/2 left-1/2 size-28 -translate-1/2 rounded-full border border-separator-border" />
      <span className={cx(tile, 'size-14 -translate-1/2 shadow-md')}><img src={brand} alt="" className="size-8 mix-blend-multiply" /></span>
      <OrbitNode x={-76} y={-44}><ProviderIcon provider="codex" className="size-6" /></OrbitNode>
      <OrbitNode x={76} y={-44}><ProviderIcon provider="claude" className="size-6" /></OrbitNode>
      <OrbitNode x={-62} y={62}><ProviderIcon provider="pi" className="size-5" /></OrbitNode>
      <OrbitNode x={62} y={62}><IconCodeSSlashLine size={20} /></OrbitNode>
    </div>
  );
}

function ToolRow({ icon: Icon, label, selected, children }: { icon: typeof IconTerminalBoxLine; label: string; selected?: boolean; children: ReactNode }) {
  return (
    <div className={cx('flex h-10 items-center gap-1.5 rounded-lg px-2 text-body-2-medium text-text-primary lg:gap-2 lg:px-2.5', selected && 'bg-background-primary-hover')}>
      <Icon size={17} className="text-foreground-icon-secondary" />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {children}
    </div>
  );
}

function ToolsVisual() {
  return (
    <div aria-hidden className={cx(visualFrame, 'flex items-center justify-center px-3 lg:px-6')}>
      <div className={cx(cardSurface, 'flex w-full max-w-72 flex-col gap-0.5 p-1.5 shadow-dropdown')}>
        <ToolRow icon={IconTerminalBoxLine} label="Terminal"><Kbd>⌘ 3</Kbd></ToolRow>
        <ToolRow icon={IconGitBranchLine} label="Git changes" selected><span className="flex gap-0.5"><Chip variant="caption" color="lime">+128</Chip><Chip variant="caption" color="rose">−16</Chip></span></ToolRow>
        <ToolRow icon={IconCommandLine} label="Skills & MCP"><Kbd>⌘ K</Kbd></ToolRow>
      </div>
    </div>
  );
}

function PrivacyVisual() {
  return (
    <div aria-hidden className={cx(visualFrame, 'flex flex-col items-center justify-center gap-4')}>
      <span className="relative grid size-24 place-items-center rounded-full border border-border-button-default bg-background-primary-default shadow-md">
        <span className="absolute -inset-3 rounded-full border border-dashed border-border-button-hover" />
        <IconShieldCheckLine size={40} className="text-accent-600" />
      </span>
      <Chip variant="caption" color="neutral" className="gap-1.5 font-mono text-caption-2-medium tracking-wider"><StatusDot color="green" />YOUR MACHINE. YOUR RULES.</Chip>
      <span className="absolute top-8 left-[22%] text-title-3-regular text-text-tertiary">+</span>
      <span className="absolute right-[20%] bottom-12 text-headline-regular text-text-tertiary">+</span>
    </div>
  );
}

function FeatureCard({ visual, number, title, body, link }: { visual: ReactNode; number: string; title: string; body: string; link: ReactNode }) {
  return (
    <article className={cx(cardSurface, 'flex flex-col overflow-hidden')}>
      {visual}
      <div className="flex flex-1 flex-col items-start gap-2 p-6">
        <span className={monoLabel}>{number}</span>
        <h3 className="mt-1 text-title-3-semibold text-text-primary">{title}</h3>
        <p className="text-body-regular text-text-secondary">{body}</p>
        <div className="mt-auto pt-3">{link}</div>
      </div>
    </article>
  );
}

function Workflow({ title, body, href, link }: { title: string; body: string; href: string; link: string }) {
  return (
    <article className="flex flex-col items-start gap-2 border-t border-separator-border pt-5">
      <h3 className="text-headline-semibold text-text-primary">{title}</h3>
      <p className="text-body-regular text-text-secondary">{body}</p>
      <LinkButton href={href} size="small" trailingIcon={IconArrowRightLine} className="mt-1">{link}</LinkButton>
    </article>
  );
}

export function Possibilities() {
  const t = useT();
  return (
    <section id="possibilities" aria-labelledby="possibilities-heading" className={cx(sectionWidth, 'py-20 md:py-24')}>
      <div className="mb-10 flex flex-col gap-6 md:mb-12 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col items-start gap-4">
          <Eyebrow>LESS FRICTION. MORE CREATION.</Eyebrow>
          <h2 id="possibilities-heading" className={sectionTitle}>{t('site.features.title1')}<br /><span className="text-text-tertiary">{t('site.features.title2')}</span></h2>
        </div>
        <p className={cx(sectionLede, 'md:text-end md:text-body-regular')}>{t('site.features.lede1')}<br />{t('site.features.lede2')}<br />{t('site.features.lede3')}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <FeatureCard visual={<AgentsVisual />} number="01 / CONNECT" title={t('site.features.agents.title')} body={t('site.features.agents.body')}
          link={<LinkButton href={`${backendRepository}#key-features`} target="_blank" rel="noreferrer" size="small" trailingIcon={IconArrowRightUpLine}>{t('site.features.agents.link')}</LinkButton>} />
        <FeatureCard visual={<ToolsVisual />} number="02 / CREATE" title={t('site.features.tools.title')} body={t('site.features.tools.body')}
          link={<LinkButton href="/docs/desktop/workbench" size="small" trailingIcon={IconArrowRightLine}>{t('site.features.tools.link')}</LinkButton>} />
        <FeatureCard visual={<PrivacyVisual />} number="03 / OWN" title={t('site.features.privacy.title')} body={t('site.features.privacy.body')}
          link={<LinkButton href="#privacy" size="small" trailingIcon={IconArrowDownLine}>{t('site.features.privacy.link')}</LinkButton>} />
      </div>
      <div className="mt-8 grid gap-x-14 gap-y-6 md:grid-cols-2">
        <Workflow title={t('site.workflows.review.title')} body={t('site.workflows.review.body')} href="/docs/desktop/workbench" link={t('site.workflows.review.link')} />
        <Workflow title={t('site.workflows.resume.title')} body={t('site.workflows.resume.body')} href="/docs/mobile" link={t('site.workflows.resume.link')} />
      </div>
    </section>
  );
}
