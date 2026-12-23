import { useEffect, useState } from 'react';
import { IconArrowDownLine, IconArrowRightUpLine, IconCloseLine, IconGithubLine, IconMenuLine } from '@/components/foundations/icons/icons';
import { ButtonLink } from '@/components/base/buttons/button';
import { LinkButton } from '@/components/base/buttons/link-button';
import { IconAction } from '@/components/ui/icon-action';
import { cx } from '@/utils/cx';
import { useT } from '../../i18n';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { Brand, focusRing, repository, sitePopover } from './ui';

const mobileRow = cx('flex h-11 items-center justify-between gap-3 rounded-lg px-3 text-body-medium text-text-primary transition-colors duration-150 hover:bg-background-primary-hover', focusRing);

export function Navigation({ basePath = '' }: { basePath?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const links = [
    { href: `${basePath}#possibilities`, label: t('site.nav.possibilities') },
    { href: `${basePath}#how-it-works`, label: t('site.nav.how') },
    { href: '/docs', label: t('site.nav.docs') },
    { href: `${basePath}#downloads`, label: t('site.nav.downloads') },
  ];
  return (
    <header className="relative z-20 mx-auto mt-4 w-full max-w-[1120px] px-3 sm:mt-6 sm:px-8">
      <nav aria-label={t('site.nav.main')} className="flex h-16 items-center justify-between gap-3 rounded-2xl border border-border-button-default bg-background-primary-default/85 py-2 ps-5 pe-2.5 shadow-xs backdrop-blur-md">
        <Brand />
        <div className="hidden items-center gap-1 md:flex lg:gap-3">
          {links.map((link) => <LinkButton key={link.href} href={link.href} variant="secondary" size="small" className="px-2 py-1">{link.label}</LinkButton>)}
        </div>
        <div className="flex items-center gap-1.5">
          <LanguageSwitcher popoverClassName={sitePopover} valueClassName="max-sm:hidden" triggerClassName="max-sm:size-9 max-sm:justify-center max-sm:px-0 max-sm:[&>svg:last-child]:hidden" />
          <ButtonLink href={`${basePath}#downloads`} leadingIcon={IconArrowDownLine}>{t('site.nav.download')}</ButtonLink>
          <IconAction icon={open ? IconCloseLine : IconMenuLine} className="md:hidden" aria-label={open ? t('site.nav.closeMenu') : t('site.nav.openMenu')} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(!open)} />
        </div>
      </nav>
      {open && (
        <nav id="mobile-navigation" aria-label={t('site.nav.mobile')} className="absolute inset-x-3 top-[calc(100%+0.5rem)] flex flex-col gap-0.5 rounded-2xl border border-border-button-default bg-background-primary-default p-2 shadow-dropdown sm:inset-x-8 md:hidden">
          <LanguageSwitcher className="mx-1 mb-1.5 mt-1" popoverClassName={sitePopover} />
          {links.map((link) => <a key={link.href} href={link.href} className={mobileRow} onClick={close}>{link.label}<IconArrowRightUpLine size={16} className="text-foreground-icon-secondary" aria-hidden /></a>)}
          <a href={repository} target="_blank" rel="noreferrer" className={mobileRow}>GitHub<IconGithubLine size={16} className="text-foreground-icon-secondary" aria-hidden /></a>
        </nav>
      )}
    </header>
  );
}
