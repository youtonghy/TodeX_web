import type { ReactNode } from 'react';
import { Chip } from '@/components/base/badges/chip';
import { cx } from '@/utils/cx';
import brand from '../../assets/brand/t-icon-light.png';
import { useT } from '../../i18n';

// Shared building blocks of the landing page. Everything here is plain
// BoardUI: semantic color tokens, the BoardUI type ramp and its surfaces, so
// the page reads like the workbench it advertises.

export const repository = 'https://github.com/youtonghy/TodeX_desktop';
export const backendRepository = 'https://github.com/youtonghy/TodeX_backend';

/** Page column: 1160px of content plus the side gutters. */
export const sectionWidth = 'mx-auto w-full max-w-[1224px] px-5 sm:px-8';

/** The BoardUI card surface (white, hairline border, soft shadow). */
export const cardSurface = 'rounded-2xl border border-border-button-default bg-background-primary-default shadow-xs';

/** Popover classes for the page's selects: content-wide, in the page's font (see website.css). */
export const sitePopover = 'website-popover w-max min-w-40';

/** Keyboard focus ring for plain anchors, the same ring BoardUI controls draw. */
export const focusRing = 'rounded-md outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-offset-2';

/** Small uppercase label in the BoardUI mono face. */
export const monoLabel = 'font-mono text-caption-2-medium tracking-wider text-text-tertiary uppercase';

/** Section heading sizes, shared so every section uses the same ramp. */
export const sectionTitle = 'text-display-4-semibold text-balance text-text-primary lg:text-display-3-semibold';
export const sectionLede = 'text-body-regular text-text-secondary md:text-headline-regular';

/** The label above a section heading: a soft BoardUI chip with an accent dot. */
export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <Chip variant="caption" color="soft" className={cx('gap-1.5 font-mono tracking-wider uppercase', className)}>
      <span aria-hidden className="size-1.5 rounded-full bg-accent-500" />
      {children}
    </Chip>
  );
}

export function Brand({ className }: { className?: string }) {
  const t = useT();
  return (
    <a href="/" aria-label={t('site.brand.home')} className={cx('inline-flex shrink-0 items-center gap-2 text-title-2-semibold text-text-primary', focusRing, className)}>
      <img src={brand} alt="" width="28" height="28" className="size-7 object-contain mix-blend-multiply" />
      <span>Tode<span className="font-normal">X</span><span className="text-accent-500">.</span></span>
    </a>
  );
}
