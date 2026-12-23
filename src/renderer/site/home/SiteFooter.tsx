import type { ReactNode } from 'react';
import { IconArrowRightUpLine, IconGithubLine } from '@/components/foundations/icons/icons';
import { LinkButton } from '@/components/base/buttons/link-button';
import { cx } from '@/utils/cx';
import { useT } from '../../i18n';
import { backendRepository, Brand, monoLabel, repository, sectionWidth } from './ui';

function Column({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <div id={id} className="flex flex-col items-start gap-2.5">
      <span className={cx(monoLabel, 'mb-1')}>{title}</span>
      {children}
    </div>
  );
}

/** A footer link; external ones open in a new tab. Resource links carry the ↗ icon. */
function FooterLink({ href, external = false, arrow = external, children }: { href: string; external?: boolean; arrow?: boolean; children: ReactNode }) {
  return (
    <LinkButton href={href} variant="secondary" size="small" trailingIcon={arrow ? IconArrowRightUpLine : undefined}
      {...(external ? { target: '_blank', rel: 'noreferrer' } : {})} className="max-sm:min-h-10">{children}</LinkButton>
  );
}

export function SiteFooter({ basePath = '' }: { basePath?: string }) {
  const t = useT();
  return (
    <footer className={cx(sectionWidth, 'pt-14')}>
      <div className="flex flex-col gap-10 pb-12 lg:flex-row lg:justify-between lg:gap-16">
        <div className="flex flex-col items-start gap-3">
          <Brand />
          <p className="text-body-2-regular text-text-secondary">{t('site.footer.tagline')}<br /><span className={cx(monoLabel, 'max-sm:hidden')}>AN OPEN WORKSPACE FOR OPEN POSSIBILITIES.</span></p>
        </div>
        <div className="grid grid-cols-2 gap-x-10 gap-y-8 sm:grid-cols-3 sm:gap-x-16">
          <Column title="PRODUCT">
            <FooterLink href={`${basePath}#possibilities`}>{t('site.nav.possibilities')}</FooterLink>
            <FooterLink href={`${basePath}#privacy`}>{t('site.privacy.label')}</FooterLink>
            <FooterLink href={`${basePath}#downloads`}>{t('site.footer.download')}</FooterLink>
            <FooterLink href={`${basePath}#web-access`}>{t('site.footer.webAccess')}</FooterLink>
          </Column>
          <Column title="RESOURCES">
            <FooterLink href={`${backendRepository}#quick-start`} external>{t('site.footer.quickstart')}</FooterLink>
            <FooterLink href="/docs" arrow>{t('site.footer.docs')}</FooterLink>
            <FooterLink href={`${repository}/issues`} external>{t('site.footer.issues')}</FooterLink>
          </Column>
          <Column id="source" title="OPEN SOURCE">
            <FooterLink href={repository} external>Desktop</FooterLink>
            <FooterLink href={backendRepository} external>Backend</FooterLink>
            <FooterLink href="https://github.com/youtonghy/TodeX_web" external>Website</FooterLink>
            <FooterLink href="https://github.com/youtonghy/TodeX_protocol" external>Protocol</FooterLink>
          </Column>
        </div>
      </div>
      <div className="flex flex-col gap-3 border-t border-separator-border py-6 text-caption-1-regular text-text-tertiary sm:flex-row sm:items-center sm:justify-between">
        <span>© {new Date().getFullYear()} TodeX. Released under the MIT License.</span>
        <LinkButton href={repository} target="_blank" rel="noreferrer" variant="secondary" size="xs" leadingIcon={IconGithubLine} trailingIcon={IconArrowRightUpLine} className="self-start sm:self-auto">{t('site.footer.open')}</LinkButton>
      </div>
    </footer>
  );
}
