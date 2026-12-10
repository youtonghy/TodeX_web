import { IconArrowDownLine, IconArrowRightLine, IconArrowRightUpLine, IconGithubLine } from '@/components/foundations/icons/icons';
import { Chip } from '@/components/base/badges/chip';
import { ButtonLink } from '@/components/base/buttons/button';
import { LinkButton } from '@/components/base/buttons/link-button';
import { cx } from '@/utils/cx';
import { useT } from '../../i18n';
import brand from '../../assets/brand/t-icon-light.png';
import { focusRing, monoLabel, sectionWidth } from './ui';

// The T of the brand icon (1024px artwork), as a bar and a stem with round ends.
const T_SHAPE = <><rect x="253" y="243" width="519" height="144" rx="72" /><rect x="433" y="300" width="159" height="482" rx="79" /></>;

/** The logo as a die-cut sticker: a white border that follows the T, lifted by a soft shadow. */
function LogoSticker() {
  return (
    <svg aria-hidden viewBox="185 175 655 675"
      className="absolute -top-7 -left-14 w-14 -rotate-12 drop-shadow-[0_6px_10px_rgb(0_0_0/0.16)] transition-transform duration-200 ease-out hover:-rotate-6 hover:scale-105 sm:-top-9 sm:-left-20 sm:w-[72px] lg:-top-12 lg:-left-28 lg:w-[88px]">
      <defs><clipPath id="logo-sticker-t">{T_SHAPE}</clipPath></defs>
      <g fill="#fff" stroke="#fff" strokeWidth="104" strokeLinejoin="round">{T_SHAPE}</g>
      <image href={brand} width="1024" height="1024" clipPath="url(#logo-sticker-t)" />
    </svg>
  );
}

export function Hero() {
  const t = useT();
  return (
    <section aria-labelledby="hero-heading" className={cx(sectionWidth, 'flex flex-col items-center pt-16 text-center sm:pt-20 lg:pt-24')}>
      <a href="#downloads" className={cx('site-appear inline-flex items-center gap-2 rounded-full border border-border-button-default bg-background-primary-default py-1 ps-1 pe-3 text-caption-1-medium text-text-secondary shadow-xs transition-colors duration-150 hover:bg-background-primary-hover', focusRing, 'rounded-full')}>
        <Chip variant="caption" color="orange" className="rounded-full font-mono tracking-wider">TODEX 2.0</Chip>
        {t('site.hero.badge')}
        <IconArrowRightUpLine size={14} aria-hidden className="text-foreground-icon-secondary" />
      </a>
      <h1 id="hero-heading" className="site-appear mt-7 text-display-3-semibold text-balance text-text-primary [--appear-delay:50ms] sm:text-display-1-semibold lg:text-large-title-semibold">
        <span className="relative">
          <LogoSticker />
          {t('site.hero.title1')}
        </span><br />{t('site.hero.title2')}<span className="text-accent-600">{t('site.hero.titleHighlight')}</span>{t('site.hero.title3')}
      </h1>
      <p className="site-appear mt-6 max-w-xl text-body-regular text-text-secondary [--appear-delay:100ms] sm:text-headline-regular">
        {t('site.hero.description')}<br /><span className="text-body-2-regular text-text-tertiary">{t('site.hero.subtitle')}</span>
      </p>
      <div className="site-appear mt-8 flex flex-wrap items-center justify-center gap-3 [--appear-delay:150ms]">
        <ButtonLink href="#downloads" leadingIcon={IconArrowDownLine} trailingIcon={IconArrowRightUpLine}>{t('site.hero.download')}</ButtonLink>
        <ButtonLink href="/app" variant="secondary" trailingIcon={IconArrowRightLine}>{t('site.hero.openBrowser')}</ButtonLink>
      </div>
      <div className="mt-14 mb-6 flex w-full flex-col items-center gap-3 text-caption-1-medium text-text-tertiary sm:mt-16 sm:flex-row sm:justify-between">
        <span className="inline-flex items-center gap-1.5"><IconGithubLine size={14} aria-hidden />{t('site.hero.footnote')}</span>
        <LinkButton href="#workspace" variant="secondary" size="xs" trailingIcon={IconArrowDownLine}>{t('site.hero.explore')}</LinkButton>
        <span className={cx(monoLabel, 'max-sm:hidden')}>BUILT FOR YOUR NEXT IDEA ↗</span>
      </div>
    </section>
  );
}
