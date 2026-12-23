import { useEffect, useState, type ReactNode } from 'react';
import type { IconComponent } from '@/components/foundations/icons/icon-style';
import { IconAppleFill, IconArrowDownLine, IconArrowRightLine, IconArrowRightUpLine, IconComputerLine, IconDownloadLine, IconServerLine, IconShieldCheckLine, IconSmartphoneLine, IconTerminalBoxLine, IconWindowsFill } from '@/components/foundations/icons/icons';
import { Chip } from '@/components/base/badges/chip';
import { StatusDot } from '@/components/base/badges/status-dot';
import { Button } from '@/components/base/buttons/button';
import { LinkButton } from '@/components/base/buttons/link-button';
import { SegmentedControl, SegmentedControlItem } from '@/components/base/segmented-control/segmented-control';
import { Select, SelectItem } from '@/components/base/select/select';
import { cx } from '@/utils/cx';
import { useLocale, useT } from '../../i18n';
import { loadReleaseCatalog, type Release, type ReleaseAsset, type ReleaseCatalog } from '../releases';
import { CopyCommand } from './CopyCommand';
import { backendRepository, cardSurface, Eyebrow, focusRing, monoLabel, repository as desktopRepository, sectionLede, sectionTitle, sectionWidth, sitePopover } from './ui';

type Platform = 'macos' | 'windows' | 'linux';
type CatalogState = { status: 'loading' } | { status: 'ready'; catalog: ReleaseCatalog } | { status: 'error' };

const platforms = [
  { id: 'macos' as const, label: 'macOS', Icon: IconAppleFill },
  { id: 'windows' as const, label: 'Windows', Icon: IconWindowsFill },
  { id: 'linux' as const, label: 'Linux', Icon: IconComputerLine },
];

// install.sh (macOS / Linux / WSL) downloads the latest release, verifies
// SHA256SUMS and installs todex-agentd; see TodeX_backend/README.md.
const backendInstallCommand = 'curl -fsSL https://raw.githubusercontent.com/youtonghy/TodeX_backend/main/install.sh | bash';

function initialPlatform(): Platform {
  const agent = navigator.userAgent.toLowerCase();
  if (agent.includes('windows')) return 'windows';
  if (agent.includes('linux') && !agent.includes('android')) return 'linux';
  return 'macos';
}

function packageLabel(asset: ReleaseAsset, t: (key: 'site.downloads.universal') => string) {
  const architecture = asset.name.includes('arm64') ? 'ARM64' : /x64|x86_64/.test(asset.name) ? 'x64' : t('site.downloads.universal');
  const format = asset.name.split('.').at(-1);
  return { architecture, format, size: `${(asset.size / 1024 / 1024).toFixed(1)} MB` };
}

/** Header shared by both cards: product icon tile, mono label, name and description. */
function CardHeader({ icon: Icon, label, name, description }: { icon: IconComponent; label: string; name: string; description: string }) {
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="grid size-11 place-items-center rounded-xl border border-border-button-default bg-background-secondary-default text-foreground-icon-primary"><Icon size={22} /></span>
        <span className={monoLabel}>{label}</span>
      </div>
      <h3 className="mt-5 text-title-2-semibold text-text-primary">{name}</h3>
      <p className="mt-2 text-body-regular text-text-secondary">{description}</p>
    </>
  );
}

function CardFooter({ children }: { children: ReactNode }) {
  return <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-separator-border pt-4">{children}</div>;
}

const card = cx(cardSurface, 'flex flex-col p-6');
const controlRow = 'mt-6 mb-4 flex min-h-9 items-center justify-between gap-3';

function DesktopCard({ platform, releases }: { platform: Platform; releases: Release[] }) {
  const t = useT();
  const [version, setVersion] = useState(releases[0]?.version ?? '');
  const release = releases.find((item) => item.version === version) ?? releases[0];
  const productName = 'Desktop';
  const assets = release?.assets.filter((asset) => asset.name.includes(`-${platform}-`) && /\.(dmg|exe|AppImage)$/.test(asset.name)) ?? [];
  const checksums = release?.assets.find((asset) => asset.name === 'SHA256SUMS');
  const latest = version === releases[0]?.version;

  return (
    <article className={card} aria-label={t('site.downloads.cardLabel', { product: productName })}>
      <CardHeader icon={IconComputerLine} label="01 / YOUR WORKSPACE" name="TodeX Desktop" description={t('site.downloads.desktopDescription')} />
      {release ? <>
        <div className={controlRow}>
          <Select aria-label={t('site.downloads.versionLabel', { product: productName })} selectedKey={version} onSelectionChange={(value) => { if (typeof value === 'string') setVersion(value); }}
            className="w-36" popoverClassName={sitePopover}>
            {releases.map((item) => <SelectItem key={item.version} id={item.version} textValue={item.version}>{item.version}</SelectItem>)}
          </Select>
          <Chip variant="caption" color={latest ? 'lime' : 'soft'} className="gap-1.5"><StatusDot color={latest ? 'green' : 'yellow'} />{latest ? t('site.downloads.stable') : t('site.downloads.history')}</Chip>
        </div>
        <div className="mb-6 flex flex-col gap-2" aria-live="polite">
          {assets.length ? assets.map((asset) => {
            const info = packageLabel(asset, t);
            return (
              <a key={asset.name} href={asset.url} aria-label={t('site.downloads.assetLabel', { product: productName, version, platform, architecture: info.architecture })}
                className={cx('group flex items-center justify-between gap-3 rounded-xl border border-border-button-default bg-background-primary-default px-4 py-3 shadow-xs transition-colors duration-150 hover:border-border-button-hover hover:bg-background-primary-hover', focusRing, 'rounded-xl')}>
                <span className="flex flex-col">
                  <strong className="text-body-semibold text-text-primary">{platform === 'macos' ? 'Apple Silicon' : info.architecture}</strong>
                  <small className="text-caption-1-regular text-text-secondary">{info.format} · {info.size}</small>
                </span>
                <span className="grid size-8 place-items-center rounded-lg bg-button-primary text-text-white shadow-xs"><IconArrowDownLine size={18} /></span>
              </a>
            );
          }) : <p className="text-body-2-regular text-text-secondary">{t('site.downloads.unavailable')}</p>}
        </div>
        <CardFooter>
          <LinkButton href={release.url} target="_blank" rel="noreferrer" variant="secondary" size="small" trailingIcon={IconArrowRightUpLine}>{t('site.downloads.releaseNotes')}</LinkButton>
          {checksums && <LinkButton href={checksums.url} variant="secondary" size="small" trailingIcon={IconArrowRightUpLine}>{t('site.downloads.checksum')}</LinkButton>}
        </CardFooter>
      </> : <p className="mt-6 text-body-2-regular text-text-secondary">{t('site.downloads.unavailable')}</p>}
    </article>
  );
}

const skeleton = 'block rounded-lg bg-background-secondary-default motion-safe:animate-pulse';

function DesktopCardSkeleton() {
  const t = useT();
  return (
    <article className={card} aria-label={t('site.downloads.cardLabel', { product: 'Desktop' })} aria-busy="true">
      <CardHeader icon={IconComputerLine} label="01 / YOUR WORKSPACE" name="TodeX Desktop" description={t('site.downloads.desktopDescription')} />
      <div className={controlRow}><span className={cx(skeleton, 'h-9 w-36')} /><span className={cx(skeleton, 'h-5 w-16')} /></div>
      <div className="mb-4 flex flex-col gap-2"><span className={cx(skeleton, 'h-[62px] rounded-xl')} /><span className={cx(skeleton, 'h-[62px] rounded-xl')} /></div>
      <span className="text-caption-1-regular text-text-tertiary">{t('site.downloads.loading')}</span>
    </article>
  );
}

function DesktopCardError({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div role="alert" className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-border-button-hover bg-background-secondary-default px-6 py-8 text-center">
      <p className="text-body-regular text-text-secondary">{t('site.downloads.error')}</p>
      <div className="flex items-center gap-4">
        <Button onClick={onRetry}>{t('site.downloads.retry')}</Button>
        <LinkButton href={`${desktopRepository}/releases`} target="_blank" rel="noreferrer" variant="secondary" size="small" trailingIcon={IconArrowRightUpLine}>Desktop</LinkButton>
      </div>
    </div>
  );
}

/** Backend installs from a script, so this card never waits on the release catalog. */
function BackendInstallCard({ platform }: { platform: Platform }) {
  const t = useT();
  return (
    <article className={card} aria-label={t('site.downloads.cardLabel', { product: 'Backend' })}>
      <CardHeader icon={IconServerLine} label="02 / YOUR ENGINE" name="TodeX Backend" description={t('site.downloads.backendDescription')} />
      <div className={controlRow}>
        <span className="inline-flex items-center gap-1.5 text-body-medium text-text-primary"><IconTerminalBoxLine size={16} className="text-foreground-icon-secondary" />{t('site.downloads.installLabel')}</span>
        <Chip variant="caption" color="soft" className="gap-1.5"><StatusDot color="green" />macOS · Linux · WSL</Chip>
      </div>
      <CopyCommand wrap command={backendInstallCommand} label={t('site.downloads.copyInstall')} />
      <p className="mt-6 text-body-2-regular text-text-secondary">{t('site.downloads.installHint')}</p>
      {platform === 'windows' ? (
        <p className="mt-2 text-body-2-regular text-text-secondary">
          {t('site.downloads.installWindows')}{' '}
          <LinkButton href={`${backendRepository}/releases/latest`} target="_blank" rel="noreferrer" size="small" trailingIcon={IconArrowRightUpLine} className="inline-flex whitespace-normal">{t('site.downloads.windowsNative')}</LinkButton>
        </p>
      ) : null}
      <div className="mb-6" />
      <CardFooter>
        <LinkButton href={`${backendRepository}/blob/main/install.sh`} target="_blank" rel="noreferrer" variant="secondary" size="small" trailingIcon={IconArrowRightUpLine}>{t('site.downloads.installScript')}</LinkButton>
        <LinkButton href={`${backendRepository}/releases`} target="_blank" rel="noreferrer" variant="secondary" size="small" trailingIcon={IconArrowRightUpLine}>{t('site.downloads.allReleases')}</LinkButton>
      </CardFooter>
    </article>
  );
}

export function Downloads() {
  const t = useT();
  const locale = useLocale();
  const [platform, setPlatform] = useState<Platform>(initialPlatform);
  const [state, setState] = useState<CatalogState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    loadReleaseCatalog(controller.signal)
      .then((catalog) => { if (!controller.signal.aborted) setState({ status: 'ready', catalog }); })
      .catch(() => { if (!controller.signal.aborted) setState({ status: 'error' }); });
    return () => controller.abort();
  }, [attempt]);

  return (
    <section id="downloads" aria-labelledby="download-heading" className={cx(sectionWidth, 'py-20 md:py-24')}>
      <div className="mb-8 flex flex-col items-center gap-4 text-center">
        <Eyebrow>READY WHEN YOU ARE</Eyebrow>
        <h2 id="download-heading" className={sectionTitle}>{t('site.downloads.title')}</h2>
        <p className={sectionLede}>{t('site.downloads.subtitle')}</p>
      </div>
      <div className="mb-8 flex justify-center">
        <SegmentedControl aria-label={t('site.downloads.platformLabel')} selectedKeys={[platform]}
          onSelectionChange={(keys) => { const [next] = [...keys]; if (next === 'macos' || next === 'windows' || next === 'linux') setPlatform(next); }}>
          {platforms.map(({ id, label, Icon }) => <SegmentedControlItem key={id} id={id} className="gap-1.5 px-4 max-sm:h-11"><Icon size={16} aria-hidden />{label}</SegmentedControlItem>)}
        </SegmentedControl>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {state.status === 'ready' ? <DesktopCard key={state.catalog.checkedAt} platform={platform} releases={state.catalog.desktop} />
          : state.status === 'error' ? <DesktopCardError onRetry={() => setAttempt((count) => count + 1)} />
            : <DesktopCardSkeleton />}
        <BackendInstallCard platform={platform} />
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-caption-1-regular text-text-tertiary">
        <p className="inline-flex items-center gap-1.5"><IconDownloadLine size={14} aria-hidden />{t('site.downloads.source')}</p>
        {state.status === 'ready' && <span className={monoLabel}>{t('site.downloads.updated', { date: new Date(state.catalog.checkedAt).toLocaleDateString(locale) })}</span>}
      </div>
      <div className={cx(cardSurface, 'mt-8 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between')}>
        <div className="flex items-start gap-4">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl border border-border-button-default bg-background-secondary-default text-foreground-icon-primary"><IconSmartphoneLine size={22} /></span>
          <span className="flex flex-col items-start gap-1">
            <strong className="text-headline-semibold text-text-primary">TodeX Native</strong>
            <small className="text-body-2-regular text-text-secondary">{t('site.downloads.mobileBody')}</small>
            <LinkButton href="/docs/mobile" size="small" trailingIcon={IconArrowRightLine} className="mt-1">{t('site.workflows.resume.link')}</LinkButton>
          </span>
        </div>
        <LinkButton href="https://github.com/youtonghy/TodeX_native" target="_blank" rel="noreferrer" variant="secondary" size="small" trailingIcon={IconArrowRightUpLine} className="shrink-0 self-start sm:self-center">{t('site.downloads.mobileRepo')}</LinkButton>
      </div>
      <div id="web-access" className={cx(cardSurface, 'mt-4 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between')}>
        <div className="flex items-start gap-4">
          <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl border border-border-button-default bg-background-secondary-default text-accent-600"><IconShieldCheckLine size={22} /></span>
          <span className="flex flex-col items-start gap-1">
            <span className="flex flex-wrap items-center gap-2">
              <strong className="text-headline-semibold text-text-primary">{t('site.downloads.webNoticeTitle')}</strong>
              <Chip variant="caption" color="orange">{t('site.downloads.webNoticeBadge')}</Chip>
            </span>
            <small className="text-body-2-regular text-text-secondary">{t('site.downloads.webNoticeBody')}</small>
            <LinkButton href={`/docs/desktop/settings#${t('site.webAccess.anchor')}`} size="small" trailingIcon={IconArrowRightLine} className="mt-1">{t('site.downloads.webAccessLink')}</LinkButton>
          </span>
        </div>
      </div>
    </section>
  );
}
