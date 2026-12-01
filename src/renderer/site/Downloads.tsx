import { useEffect, useState } from 'react';
import { IconAppleFill, IconArrowDownLine, IconArrowRightLine, IconArrowRightUpLine, IconComputerLine, IconDownloadLine, IconServerLine, IconTerminalBoxLine, IconWindowsFill } from '@/components/foundations/icons/icons';
import { Button, ButtonLink } from '@/components/base/buttons/button';
import { SegmentedControl, SegmentedControlItem } from '@/components/base/segmented-control/segmented-control';
import { Select, SelectItem } from '@/components/base/select/select';
import { useLocale, useT } from '../i18n';
import { CopyCommand } from './CopyCommand';
import { loadReleaseCatalog, type Release, type ReleaseAsset, type ReleaseCatalog } from './releases';

type Platform = 'macos' | 'windows' | 'linux';
type CatalogState = { status: 'loading' } | { status: 'ready'; catalog: ReleaseCatalog } | { status: 'error' };

const platforms = [
  { id: 'macos' as const, label: 'macOS', Icon: IconAppleFill },
  { id: 'windows' as const, label: 'Windows', Icon: IconWindowsFill },
  { id: 'linux' as const, label: 'Linux', Icon: IconComputerLine },
];

const desktopRepository = 'https://github.com/youtonghy/TodeX_desktop';
const backendRepository = 'https://github.com/youtonghy/TodeX_backend';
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

function DesktopCard({ platform, releases }: { platform: Platform; releases: Release[] }) {
  const t = useT();
  const [version, setVersion] = useState(releases[0]?.version ?? '');
  const release = releases.find((item) => item.version === version) ?? releases[0];
  const productName = 'Desktop';
  const assets = release?.assets.filter((asset) => asset.name.includes(`-${platform}-`) && /\.(dmg|exe|AppImage)$/.test(asset.name)) ?? [];
  const checksums = release?.assets.find((asset) => asset.name === 'SHA256SUMS');

  return (
    <article className="download-card" aria-label={t('site.downloads.cardLabel', { product: productName })}>
      <div className="download-card-top"><span className="product-symbol"><IconComputerLine size={23} /></span><span className="mono">01 / YOUR WORKSPACE</span></div>
      <h3>TodeX Desktop</h3>
      <p className="download-description">{t('site.downloads.desktopDescription')}</p>
      {release ? <>
        <div className="release-control">
          <Select aria-label={t('site.downloads.versionLabel', { product: productName })} selectedKey={version} onSelectionChange={(value) => { if (typeof value === 'string') setVersion(value); }}
            className="release-select" popoverClassName="website-select-popover">
            {releases.map((item) => <SelectItem key={item.version} id={item.version} textValue={item.version}>{item.version}</SelectItem>)}
          </Select>
          <span className="release-status"><i />{version === releases[0]?.version ? t('site.downloads.stable') : t('site.downloads.history')}</span>
        </div>
        <div className="download-assets" aria-live="polite">
          {assets.length ? assets.map((asset) => {
            const info = packageLabel(asset, t);
            return <a className="download-asset" key={asset.name} href={asset.url} aria-label={t('site.downloads.assetLabel', { product: productName, version, platform, architecture: info.architecture })}>
              <span><strong>{platform === 'macos' ? 'Apple Silicon' : info.architecture}</strong><small>{info.format} <span>·</span> {info.size}</small></span>
              <span className="asset-download-icon"><IconArrowDownLine size={19} /></span>
            </a>;
          }) : <p className="download-unavailable">{t('site.downloads.unavailable')}</p>}
        </div>
        <div className="download-card-footer"><a href={release.url} target="_blank" rel="noreferrer">{t('site.downloads.releaseNotes')} <IconArrowRightUpLine size={14} /></a>{checksums && <a href={checksums.url}>{t('site.downloads.checksum')} <IconArrowRightUpLine size={14} /></a>}</div>
      </> : <p className="download-unavailable">{t('site.downloads.unavailable')}</p>}
    </article>
  );
}

function DesktopCardSkeleton() {
  const t = useT();
  return (
    <article className="download-card" aria-label={t('site.downloads.cardLabel', { product: 'Desktop' })} aria-busy="true">
      <div className="download-card-top"><span className="product-symbol"><IconComputerLine size={23} /></span><span className="mono">01 / YOUR WORKSPACE</span></div>
      <h3>TodeX Desktop</h3>
      <p className="download-description">{t('site.downloads.desktopDescription')}</p>
      <div className="release-control"><span className="download-skeleton download-skeleton-select" /><span className="download-skeleton download-skeleton-status" /></div>
      <div className="download-assets"><span className="download-skeleton download-skeleton-asset" /><span className="download-skeleton download-skeleton-asset" /></div>
      <span className="download-loading-text">{t('site.downloads.loading')}</span>
    </article>
  );
}

function DesktopCardError({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div className="download-unavailable-panel" role="alert">
      <p>{t('site.downloads.error')}</p>
      <div className="download-unavailable-actions">
        <Button variant="primary" className="site-button" onClick={onRetry}>{t('site.downloads.retry')}</Button>
        <a href={`${desktopRepository}/releases`} target="_blank" rel="noreferrer">Desktop <IconArrowRightUpLine size={14} /></a>
      </div>
    </div>
  );
}

/** Backend installs from a script, so this card never waits on the release catalog. */
function BackendInstallCard({ platform }: { platform: Platform }) {
  const t = useT();
  return (
    <article className="download-card" aria-label={t('site.downloads.cardLabel', { product: 'Backend' })}>
      <div className="download-card-top"><span className="product-symbol"><IconServerLine size={23} /></span><span className="mono">02 / YOUR ENGINE</span></div>
      <h3>TodeX Backend</h3>
      <p className="download-description">{t('site.downloads.backendDescription')}</p>
      <div className="release-control"><span className="install-label"><IconTerminalBoxLine size={15} />{t('site.downloads.installLabel')}</span><span className="release-status"><i />macOS · Linux · WSL</span></div>
      <CopyCommand className="install-command" command={backendInstallCommand} label={t('site.downloads.copyInstall')} />
      <p className="install-hint">{t('site.downloads.installHint')}</p>
      {platform === 'windows' ? <p className="install-hint install-windows">{t('site.downloads.installWindows')} <a href={`${backendRepository}/releases/latest`} target="_blank" rel="noreferrer">{t('site.downloads.windowsNative')} <IconArrowRightUpLine size={12} /></a></p> : null}
      <div className="download-card-footer"><a href={`${backendRepository}/blob/main/install.sh`} target="_blank" rel="noreferrer">{t('site.downloads.installScript')} <IconArrowRightUpLine size={14} /></a><a href={`${backendRepository}/releases`} target="_blank" rel="noreferrer">{t('site.downloads.allReleases')} <IconArrowRightUpLine size={14} /></a></div>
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
    <section className="downloads section-width" id="downloads" aria-labelledby="download-heading">
      <div className="section-heading centered"><span className="eyebrow"><span /> READY WHEN YOU ARE</span><h2 id="download-heading">{t('site.downloads.title')}</h2><p>{t('site.downloads.subtitle')}</p></div>
      <SegmentedControl className="platform-picker" aria-label={t('site.downloads.platformLabel')} selectedKeys={[platform]}
        onSelectionChange={(keys) => { const [next] = [...keys]; if (next === 'macos' || next === 'windows' || next === 'linux') setPlatform(next); }}>
        {platforms.map(({ id, label, Icon }) => <SegmentedControlItem key={id} id={id} className="platform-button"><Icon size={18} aria-hidden />{label}</SegmentedControlItem>)}
      </SegmentedControl>
      <div className="download-grid">
        {state.status === 'ready' ? <DesktopCard key={state.catalog.checkedAt} platform={platform} releases={state.catalog.desktop} />
          : state.status === 'error' ? <DesktopCardError onRetry={() => setAttempt((count) => count + 1)} />
            : <DesktopCardSkeleton />}
        <BackendInstallCard platform={platform} />
      </div>
      <div className="download-extras"><p><IconDownloadLine size={16} /> {t('site.downloads.source')}</p>{state.status === 'ready' && <span className="mono">{t('site.downloads.updated', { date: new Date(state.catalog.checkedAt).toLocaleDateString(locale) })}</span>}</div>
      <div className="mobile-release">
        <div><span className="mobile-release-icon" aria-hidden="true">↗</span><span><strong>TodeX Native</strong><small>{t('site.downloads.mobileBody')}</small><a className="text-link" href="/docs/mobile">{t('site.workflows.resume.link')} <IconArrowRightLine size={14} /></a></span></div>
        <a className="text-link" href="https://github.com/youtonghy/TodeX_native" target="_blank" rel="noreferrer">{t('site.downloads.mobileRepo')} <IconArrowRightUpLine size={16} /></a>
      </div>
      <p className="browser-alternative">{t('site.downloads.hasBackend')}<ButtonLink href="/app" variant="ghost" trailingIcon={IconArrowRightUpLine}>{t('site.downloads.openWeb')}</ButtonLink></p>
    </section>
  );
}
