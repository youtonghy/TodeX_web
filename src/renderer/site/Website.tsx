import { useEffect, useRef, useState } from 'react';
import { IconArrowDownLine, IconArrowRightLine, IconArrowRightUpLine, IconCloseLine, IconCodeSSlashLine, IconCommandLine, IconComputerLine, IconGitBranchLine, IconGithubLine, IconGlobalLine, IconMenuLine, IconServerLine, IconShieldCheckLine, IconTerminalBoxLine } from '@/components/foundations/icons/icons';
import { ButtonLink } from '@/components/base/buttons/button';
import { IconAction } from '@/components/ui/icon-action';
import { ProviderIcon } from '../components/ProviderIcon';
import { useLocale, useT } from '../i18n';
import brand from '../assets/brand/t-icon-light.png';
import { DEMO_PATH, demoFrameSize, type DemoPlaybackMessage } from '../demo/playback';
import { CopyCommand } from './CopyCommand';
import { Downloads } from './Downloads';
import { LanguageSwitcher } from './LanguageSwitcher';

const repository = 'https://github.com/youtonghy/TodeX_desktop';
const backendRepository = 'https://github.com/youtonghy/TodeX_backend';
// Mirrors the backend provider drivers (TodeX_backend/src/provider); ACP is rendered separately with a generic icon.
const supportedAgents = [{ id: 'codex', label: 'Codex' }, { id: 'claude', label: 'Claude Code' }, { id: 'pi', label: 'Pi' }, { id: 'grok', label: 'Grok Build' }, { id: 'devin', label: 'Devin' }, { id: 'opencode', label: 'OpenCode' }, { id: 'antigravity', label: 'Antigravity' }, { id: 'deepseek-harness', label: 'DeepSeek Harness' }, { id: 'omp', label: 'omp' }];

function Brand({ footer = false }: { footer?: boolean }) {
  const t = useT();
  return <a className={`site-brand${footer ? ' footer-brand' : ''}`} href="/" aria-label={t('site.brand.home')}><img src={brand} alt="" width="36" height="36" /><span>Tode<span className="brand-x">X</span><span className="brand-period">.</span></span></a>;
}

function Navigation() {
  const t = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, []);
  const links = [{ href: '#possibilities', label: t('site.nav.possibilities') }, { href: '#how-it-works', label: t('site.nav.how') }, { href: '/docs', label: t('site.nav.docs') }, { href: '#downloads', label: t('site.nav.downloads') }];
  return <header className="site-header">
    <nav className="site-nav" aria-label={t('site.nav.main')}><Brand /><div className="desktop-nav-links">{links.map((link) => <a href={link.href} key={link.href}>{link.label}</a>)}</div><div className="nav-actions"><LanguageSwitcher /><ButtonLink href="/app" className="site-button nav-app" trailingIcon={IconArrowRightUpLine}>{t('site.nav.openApp')}</ButtonLink><IconAction icon={open ? IconCloseLine : IconMenuLine} className="mobile-menu-button" aria-label={open ? t('site.nav.closeMenu') : t('site.nav.openMenu')} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(!open)} /></div></nav>
    {open && <nav id="mobile-navigation" className="mobile-navigation" aria-label={t('site.nav.mobile')}><LanguageSwitcher className="mobile-language-switcher" />{links.map((link) => <a href={link.href} key={link.href} onClick={() => setOpen(false)}>{link.label}<IconArrowRightUpLine size={17} /></a>)}<a href={repository} target="_blank" rel="noreferrer">GitHub<IconGithubLine size={17} /></a></nav>}
  </header>;
}

// The preview is the real workbench (/demo) on the desktop's demo fixtures,
// with a scripted walkthrough playing on top.
function DemoFrame({ width }: { width: number }) {
  const locale = useLocale();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || !loaded) return;
    const observer = new IntersectionObserver(([entry]) => {
      const message: DemoPlaybackMessage = { type: 'todex-demo-playback', playing: entry.isIntersecting };
      frame.contentWindow?.postMessage(message, window.location.origin);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [loaded]);
  const size = demoFrameSize(width);
  const scale = width / size.width;
  return <iframe ref={frameRef} src={`${DEMO_PATH}?lang=${locale}&autoplay`} title="TodeX" loading="lazy" inert className={loaded ? 'is-loaded' : undefined} onLoad={() => setLoaded(true)} style={{ width: size.width, height: size.height, transform: `scale(${scale})` }} />;
}

function WorkbenchPreview() {
  const t = useT();
  const locale = useLocale();
  const stageRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);
  const size = demoFrameSize(width);
  return <div className="workbench-preview">
    <div className="preview-titlebar"><div className="window-dots"><i /><i /><i /></div><span><img src={brand} alt="" /> TodeX <span className="preview-title-slash">/</span> <span className="preview-title-project">your next big idea</span></span><span className="preview-demo-label">{t('site.preview.demoLabel')}</span></div>
    <div ref={stageRef} className="preview-stage" role="img" aria-label={t('site.preview.ariaLabel')} style={width ? { height: Math.round(size.height * width / size.width) } : undefined}>
      {width ? <DemoFrame key={locale} width={width} /> : null}
    </div>
  </div>;
}

function PrivacyPromise() {
  const t = useT();
  return (
    <section id="privacy" className="section-width how-inner privacy-promise" aria-labelledby="privacy-heading">
      <div className="how-intro">
        <span className="eyebrow"><span />{t('site.privacy.label')}</span>
        <h2 id="privacy-heading">{t('site.privacy.title')}</h2>
        <p>{t('site.privacy.promise')}</p>
        <a className="text-link" href="/docs/backend/security">{t('site.privacy.guide')} <IconArrowRightLine size={16} /></a>
      </div>
      <dl className="privacy-details">
        <dt>{t('site.privacy.mesh.title')}</dt><dd>{t('site.privacy.mesh.body')}</dd>
        <dt>{t('site.privacy.transport.title')}</dt><dd>{t('site.privacy.transport.body')}</dd>
        <dt>{t('site.privacy.source.title')}</dt><dd>{t('site.privacy.source.body')} <a className="text-link" href="#source">{t('site.privacy.source.link')} <IconArrowRightLine size={14} /></a></dd>
      </dl>
    </section>
  );
}

export function Website() {
  const t = useT();
  const locale = useLocale();
  useEffect(() => {
    document.title = t('site.meta.title');
    document.querySelector('meta[name="description"]')?.setAttribute('content', t('site.meta.description'));
  }, [t, locale]);
  useEffect(() => {
    // The page is a deferred entry, so restore direct section links after mount.
    const section = document.getElementById(window.location.hash.slice(1));
    section?.scrollIntoView({ behavior: 'instant' });
  }, []);
  return <div className="website">
    <a href="#main-content" className="skip-link">{t('site.skip')}</a>
    <div className="hero-sky" aria-hidden="true" />
    <Navigation />
    <main id="main-content">
      <section className="hero" aria-labelledby="hero-heading">
        <a href="#downloads" className="hero-badge mono"><span /> TODEX 2.0 <span className="badge-divider">/</span> {t('site.hero.badge')} <IconArrowRightUpLine size={12} /></a>
        <h1 id="hero-heading">{t('site.hero.title1')}<br />{t('site.hero.title2')}<span className="hero-highlight">{t('site.hero.titleHighlight')}<svg viewBox="0 0 360 18" preserveAspectRatio="none" aria-hidden="true"><path d="M3 13Q130-2 353 8M46 16Q216 7 357 14" /></svg></span>{t('site.hero.title3')}</h1>
        <p className="hero-description">{t('site.hero.description')}<br /><span>{t('site.hero.subtitle')}</span></p>
        <div className="hero-actions"><ButtonLink href="#downloads" className="site-button hero-download" leadingIcon={IconArrowDownLine} trailingIcon={IconArrowRightUpLine}>{t('site.hero.download')}</ButtonLink><a href="/app" className="hero-secondary">{t('site.hero.openBrowser')} <IconArrowRightLine size={17} /></a></div>
        <div className="hero-footnotes"><span><IconGithubLine size={14} /> {t('site.hero.footnote')}</span><a href="#workspace">{t('site.hero.explore')} <IconArrowDownLine size={13} /></a><span className="mono">BUILT FOR YOUR NEXT IDEA ↗</span></div>
      </section>
      <section className="workspace-section section-width" id="workspace" aria-label={t('site.preview.sectionLabel')}><WorkbenchPreview /><div className="preview-caption"><span><span className="tiny-dot" /> ONE WORKSPACE. EVERY POSSIBILITY.</span><p>{t('site.preview.caption')}</p></div></section>
      <section className="providers section-width" aria-label={t('site.providers.label')}><p className="mono">YOUR FAVORITE AGENTS.<br /><span>ONE CONNECTED WORKSPACE.</span></p><div className="provider-marquee"><div className="provider-track">{[false, true].map((duplicate) => <div className="provider-group" key={String(duplicate)} aria-hidden={duplicate || undefined}>{supportedAgents.map((provider) => <span className="provider-wordmark" key={provider.id}><ProviderIcon provider={provider.id} className="site-provider-icon" />{provider.label}</span>)}<span className="provider-wordmark"><IconCodeSSlashLine size={26} /> ACP</span></div>)}</div></div></section>
      <section className="possibilities section-width" id="possibilities" aria-labelledby="possibilities-heading"><div className="section-heading split-heading"><div><span className="eyebrow"><span /> LESS FRICTION. MORE CREATION.</span><h2 id="possibilities-heading">{t('site.features.title1')}<br /><span>{t('site.features.title2')}</span></h2></div><p>{t('site.features.lede1')}<br />{t('site.features.lede2')}<br />{t('site.features.lede3')}</p></div>
        <div className="features-grid">
          <article className="feature-card feature-agents"><div className="feature-visual agents-visual" aria-hidden="true"><div className="agent-orbit orbit-outer" /><div className="agent-orbit orbit-inner" /><span className="orbit-center"><img src={brand} alt="" /></span><span className="orbit-node orbit-codex"><ProviderIcon provider="codex" className="size-7" /></span><span className="orbit-node orbit-claude"><ProviderIcon provider="claude" className="size-7" /></span><span className="orbit-node orbit-pi"><ProviderIcon provider="pi" className="size-6" /></span><span className="orbit-node orbit-code"><IconCodeSSlashLine size={25} /></span></div><div className="feature-copy"><span className="mono feature-number">01 / CONNECT</span><h3>{t('site.features.agents.title')}</h3><p>{t('site.features.agents.body')}</p><a href={`${backendRepository}#key-features`} target="_blank" rel="noreferrer">{t('site.features.agents.link')} <IconArrowRightUpLine size={16} /></a></div></article>
          <article className="feature-card"><div className="feature-visual tools-visual" aria-hidden="true"><div className="tool-stack stack-back"><IconTerminalBoxLine size={17} /><span>Terminal</span><span className="tool-key">⌘ 3</span></div><div className="tool-stack stack-middle"><IconGitBranchLine size={17} /><span>Git changes</span><span className="tool-diff">+128 −16</span></div><div className="tool-stack stack-front"><IconCommandLine size={17} /><span>Skills & MCP</span><span className="tool-key">⌘ K</span></div></div><div className="feature-copy"><span className="mono feature-number">02 / CREATE</span><h3>{t('site.features.tools.title')}</h3><p>{t('site.features.tools.body')}</p><a href="/app">{t('site.features.tools.link')} <IconArrowRightUpLine size={16} /></a></div></article>
          <article className="feature-card"><div className="feature-visual privacy-visual" aria-hidden="true"><div className="privacy-ring"><IconShieldCheckLine size={49} strokeWidth={0.3} /></div><div className="privacy-tag mono"><span /> YOUR MACHINE. YOUR RULES.</div><span className="privacy-spark spark-one">+</span><span className="privacy-spark spark-two">+</span></div><div className="feature-copy"><span className="mono feature-number">03 / OWN</span><h3>{t('site.features.privacy.title')}</h3><p>{t('site.features.privacy.body')}</p><a href="#privacy">{t('site.features.privacy.link')} <IconArrowDownLine size={16} /></a></div></article>
        </div>
        <div className="workflows">
          <article>
            <h3>{t('site.workflows.review.title')}</h3>
            <p>{t('site.workflows.review.body')}</p>
            <a className="text-link" href="/docs/desktop/workbench">{t('site.workflows.review.link')} <IconArrowRightLine size={16} /></a>
          </article>
          <article>
            <h3>{t('site.workflows.resume.title')}</h3>
            <p>{t('site.workflows.resume.body')}</p>
            <a className="text-link" href="/docs/mobile">{t('site.workflows.resume.link')} <IconArrowRightLine size={16} /></a>
          </article>
        </div>
      </section>
      <section className="how-section" id="how-it-works" aria-labelledby="how-heading"><div className="section-width how-inner"><div className="how-intro"><span className="eyebrow"><span /> LOCAL ROOTS. LIMITLESS REACH.</span><h2 id="how-heading">{t('site.how.title1')}<br />{t('site.how.title2')}</h2><p>{t('site.how.lede1')}<br />{t('site.how.lede2')}</p><a href={`${backendRepository}#quick-start`} target="_blank" rel="noreferrer" className="text-link">{t('site.how.guide')} <IconArrowRightUpLine size={17} /></a><div className="connection-map" aria-label={t('site.how.mapLabel')}><div className="connection-clients"><span><IconComputerLine size={20} /> Desktop</span><span><IconGlobalLine size={20} /> Web</span></div><div className="connection-lines" aria-hidden="true"><span /><span /></div><div className="connection-backend"><IconServerLine size={24} /><span>{t('site.how.backend')}<small>{t('site.how.backendSub')}</small></span><i /></div></div></div><ol className="setup-steps"><li><span className="step-number mono">01</span><div><h3>{t('site.how.step1.title')}</h3><p>{t('site.how.step1.body')}</p><CopyCommand command="todex-agentd tui" label={t('site.how.copy.label')} /></div></li><li><span className="step-number mono">02</span><div><h3>{t('site.how.step2.title')}</h3><p>{t('site.how.step2.body')}</p><span className="step-note"><IconShieldCheckLine size={14} /> {t('site.how.step2.note')}</span></div></li><li><span className="step-number mono">03</span><div><h3>{t('site.how.step3.title')}</h3><p>{t('site.how.step3.body')}</p><a href="/app" className="text-link">{t('site.how.step3.link')} <IconArrowRightLine size={16} /></a></div></li></ol></div></section>
      <PrivacyPromise />
      <Downloads />
      <section className="closing-section"><span className="eyebrow"><span /> THE NEXT CHAPTER IS YOURS</span><h2>{t('site.closing.title')}</h2><p>{t('site.closing.body')}</p><ButtonLink href="/app" className="site-button" trailingIcon={IconArrowRightUpLine}>{t('site.closing.cta')}</ButtonLink><span className="closing-coordinate mono" aria-hidden="true">IDEA → BUILD → WHAT'S NEXT?</span></section>
    </main>
    <footer className="site-footer section-width">
      <div className="footer-top">
        <div><Brand footer /><p>{t('site.footer.tagline')}<br /><span className="mono">AN OPEN WORKSPACE FOR OPEN POSSIBILITIES.</span></p></div>
        <div className="footer-links">
          <div>
            <span className="mono">PRODUCT</span>
            <a href="#possibilities">{t('site.nav.possibilities')}</a>
            <a href="#privacy">{t('site.privacy.label')}</a>
            <a href="#downloads">{t('site.footer.download')}</a>
            <a href="/app">{t('site.footer.workbench')}</a>
          </div>
          <div>
            <span className="mono">RESOURCES</span>
            <a href={`${backendRepository}#quick-start`} target="_blank" rel="noreferrer">{t('site.footer.quickstart')} <IconArrowRightUpLine size={12} /></a>
            <a href="/docs">{t('site.footer.docs')} <IconArrowRightUpLine size={12} /></a>
            <a href={`${repository}/issues`} target="_blank" rel="noreferrer">{t('site.footer.issues')} <IconArrowRightUpLine size={12} /></a>
          </div>
          <div id="source">
            <span className="mono">OPEN SOURCE</span>
            <a href={repository} target="_blank" rel="noreferrer">Desktop <IconArrowRightUpLine size={12} /></a>
            <a href={backendRepository} target="_blank" rel="noreferrer">Backend <IconArrowRightUpLine size={12} /></a>
            <a href="https://github.com/youtonghy/TodeX_web" target="_blank" rel="noreferrer">Web <IconArrowRightUpLine size={12} /></a>
            <a href="https://github.com/youtonghy/TodeX_protocol" target="_blank" rel="noreferrer">Protocol <IconArrowRightUpLine size={12} /></a>
          </div>
        </div>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} TodeX. <span className="footer-license">Released under the MIT License.</span></span><a href={repository} target="_blank" rel="noreferrer"><IconGithubLine size={15} /> {t('site.footer.open')} <IconArrowRightUpLine size={13} /></a></div>
    </footer>
  </div>;
}
