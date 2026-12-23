import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IconArrowLeftLine, IconArrowRightLine, IconArrowRightUpLine, IconBookOpenLine, IconCloseLine, IconGithubLine, IconMenuLine, IconSearchLine } from '@/components/foundations/icons/icons';
import type { Components } from 'react-markdown';
import { IconAction } from '@/components/ui/icon-action';
import { TreeView, TreeViewItem } from '@/components/base/tree-view/tree-view';
import { useLocale, useT } from '../../i18n';
import brand from '../../assets/brand/t-icon-light.png';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { DocsDemo } from './DocsDemo';
import { DocsMarkdown } from './DocsMarkdown';
import { ancestorsOf, defaultDocSlug, docPageOrder, docsRootId, getDocsContent, isDocSlug, pageToItemId, parseDocSegments, type DocTreeItem } from './docsContent';
import './docs.css';

const repository = 'https://github.com/youtonghy/TodeX_desktop';

function slugFromPath(pathname: string): string {
  const slug = pathname.replace(/^\/docs\/?/, '').replace(/\/+$/, '');
  return isDocSlug(slug) ? slug : defaultDocSlug;
}

function docsPath(slug: string) {
  return `/docs/${slug}`;
}

function slugify(text: string): string {
  return text.toLowerCase().trim().replace(/[`*_~]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
}

function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (typeof node === 'object' && 'props' in node) return textOf((node.props as { children?: ReactNode }).children);
  return '';
}

type TocEntry = { id: string; text: string; depth: 2 | 3 };

function tocOf(markdown: string): TocEntry[] {
  const entries: TocEntry[] = [];
  let inFence = false;
  for (const line of markdown.split('\n')) {
    if (line.trimStart().startsWith('```')) inFence = !inFence;
    if (inFence) continue;
    const match = /^(#{2,3})\s+(.+?)\s*#*$/.exec(line);
    if (match) entries.push({ id: slugify(match[2]), text: match[2], depth: match[1].length as 2 | 3 });
  }
  return entries;
}

/** One nav node and its children; ids are the item keys in `items`. */
function renderNavItem(id: string, items: Record<string, DocTreeItem>): ReactNode {
  const item = items[id];
  if (!item) return null;
  return (
    <TreeViewItem key={id} id={id} label={item.title} icon={null}>
      {item.children?.map((child) => renderNavItem(child, items))}
    </TreeViewItem>
  );
}

export function DocsPage() {
  const locale = useLocale();
  // Remount on locale change so the nav, search and page state start fresh
  // in the new language; the current page survives via the URL.
  return <DocsPageView key={locale} />;
}

function DocsPageView() {
  const t = useT();
  const locale = useLocale();
  const docs = getDocsContent(locale);
  const [slug, setSlug] = useState(() => slugFromPath(window.location.pathname));
  // Folders the user opened/closed. Sections render as static group labels,
  // each over its own tree, so their ids are never in this list.
  const [expanded, setExpanded] = useState<string[]>(() => ancestorsOf(slugFromPath(window.location.pathname)));
  const [query, setQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeHeading, setActiveHeading] = useState('');
  const contentRef = useRef<HTMLElement>(null);

  const page = docs.pages[slug] ?? docs.pages[defaultDocSlug];
  const toc = useMemo(() => tocOf(page.body), [page.body]);
  const segments = useMemo(() => parseDocSegments(page.body), [page.body]);
  const index = docPageOrder.indexOf(page.slug);
  const prev = index > 0 ? docs.pages[docPageOrder[index - 1]] : null;
  const next = index >= 0 && index < docPageOrder.length - 1 ? docs.pages[docPageOrder[index + 1]] : null;
  const crumbs = docs.navIndex.get(page.slug)?.trail ?? [page.title];
  const searching = query.trim().length > 0;
  const filtered = useMemo(() => (searching ? docs.filterTree(query) : null), [docs, searching, query]);
  const items = filtered?.items ?? docs.treeItems;
  const expandedItems = filtered?.expandedIds ?? expanded;
  const selectedItem = pageToItemId.get(page.slug) ?? page.slug;

  const navigate = useCallback((target: string) => {
    if (!isDocSlug(target)) return;
    window.history.pushState(null, '', docsPath(target));
    setSlug(target);
    setExpanded((prev) => [...new Set([...prev, ...ancestorsOf(target)])]);
    setDrawerOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  // Choosing a row opens its page; a folder without a page toggles instead.
  const activate = useCallback((id: string) => {
    const item = items[id];
    if (item?.page) navigate(item.page);
    else if (item?.children?.length && !searching) {
      setExpanded((prev) => (prev.includes(id) ? prev.filter((key) => key !== id) : [...prev, id]));
    }
  }, [items, navigate, searching]);

  useEffect(() => {
    const onPop = () => {
      const next = slugFromPath(window.location.pathname);
      setSlug(next);
      setExpanded((prev) => [...new Set([...prev, ...ancestorsOf(next)])]);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    document.title = t('docs.meta.title', { page: page.title });
    setActiveHeading('');
    // Deep links: restore the anchor once the new page has rendered.
    const anchor = window.location.hash.slice(1);
    if (anchor) requestAnimationFrame(() => document.getElementById(anchor)?.scrollIntoView());
  }, [page.slug, page.title, t]);

  // "/" focuses the docs search, like most documentation sites.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== '/' || target?.closest('input, textarea, [contenteditable="true"]')) return;
      event.preventDefault();
      document.querySelector<HTMLInputElement>('.docs-search input')?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Scroll-spy for the right-hand outline.
  useEffect(() => {
    const root = contentRef.current;
    if (!root || !toc.length) return;
    const headings = toc
      .map((entry) => root.querySelector<HTMLElement>(`#${CSS.escape(entry.id)}`))
      .filter((el): el is HTMLElement => Boolean(el));
    if (!headings.length) return;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) setActiveHeading(entry.target.id);
    }, { rootMargin: '-96px 0px -70% 0px' });
    headings.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [page.slug, toc]);

  const markdownComponents = useMemo<Components>(() => ({
    h2: ({ children, node: _node, ...props }) => <h2 id={slugify(textOf(children))} {...props}>{children}</h2>,
    h3: ({ children, node: _node, ...props }) => <h3 id={slugify(textOf(children))} {...props}>{children}</h3>,
    a: ({ href, children, node: _node, ref: _ref, ...props }) => {
      const internal = href?.startsWith('/docs/') ? href.replace(/^\/docs\/?/, '') : null;
      return (
        <a {...props} href={href} target={href?.startsWith('http') ? '_blank' : undefined} rel={href?.startsWith('http') ? 'noreferrer' : undefined}
          onClick={internal ? (event) => { event.preventDefault(); navigate(internal); } : undefined}>
          {children}
        </a>
      );
    },
  }), [navigate]);

  // Escape closes the mobile nav drawer.
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const nav = (
    <>
      <label className="docs-search">
        <IconSearchLine size={14} />
        <input type="search" value={query} placeholder={t('docs.search.placeholder')} aria-label={t('docs.search.placeholder')}
          onChange={(event) => setQuery(event.target.value)} />
        <kbd>/</kbd>
      </label>
      {searching && !filtered?.expandedIds.length ? <p className="docs-no-results">{t('docs.nav.noResults')}</p> : null}
      {items[docsRootId]?.children?.map((sectionId) => {
        const section = items[sectionId];
        if (!section) return null;
        const headingId = `docs-nav-${sectionId}`;
        return (
          <div className="docs-nav-section" key={sectionId}>
            <p className="docs-nav-section-title" id={headingId}>{section.title}</p>
            <TreeView aria-labelledby={headingId} size="sm" showGuides={false} className="docs-tree"
              disallowEmptySelection selectedKeys={[selectedItem]} expandedKeys={expandedItems}
              onSelectionChange={(keys) => { if (keys !== 'all') { const [id] = [...keys]; if (typeof id === 'string') activate(id); } }}
              onExpandedChange={(keys) => { if (!searching) setExpanded([...keys].filter((key): key is string => typeof key === 'string')); }}>
              {section.children?.map((child) => renderNavItem(child, items))}
            </TreeView>
          </div>
        );
      })}
    </>
  );

  return (
    <div className="docs-page">
      <header className="docs-header">
        <a className="docs-brand" href="/" aria-label={t('site.brand.home')}>
          <img src={brand} alt="" width="26" height="26" />
          <span>Tode<span className="brand-x">X</span><span className="brand-period">.</span></span>
        </a>
        <span className="docs-brand-divider" aria-hidden="true">/</span>
        <a className="docs-section-link" href="/docs"><IconBookOpenLine size={14} /> {t('docs.brand')}</a>
        <div className="docs-header-actions">
          <LanguageSwitcher />
          <a className="docs-header-link" href={repository} target="_blank" rel="noreferrer" aria-label="GitHub"><IconGithubLine size={17} /></a>
          <a href="/#downloads" className="docs-open-app">{t('site.nav.download')} <IconArrowRightUpLine size={13} /></a>
          <IconAction icon={drawerOpen ? IconCloseLine : IconMenuLine} className="docs-nav-toggle"
            aria-label={drawerOpen ? t('site.nav.closeMenu') : t('site.nav.openMenu')} aria-expanded={drawerOpen} onClick={() => setDrawerOpen(!drawerOpen)} />
        </div>
      </header>

      <div className="docs-layout">
        {/* One <aside> serves both layouts: sticky sidebar on desktop, fixed
            drawer on mobile — the nav trees mount in exactly one place, so
            ids and focus are never duplicated across containers. */}
        <aside className={`docs-sidebar${drawerOpen ? ' open' : ''}`} aria-label={t('docs.nav.main')}>
          <div className="docs-drawer-head">
            <span>{t('docs.brand')}</span>
            <IconAction icon={IconCloseLine} aria-label={t('site.nav.closeMenu')} onClick={() => setDrawerOpen(false)} />
          </div>
          <nav className="docs-nav">{nav}</nav>
        </aside>

        <main className="docs-content" ref={contentRef}>
          <nav className="docs-breadcrumb" aria-label={t('docs.breadcrumb.label')}>
            {crumbs.slice(0, -1).map((crumb) => <span key={crumb}>{crumb}</span>)}
            <span className="docs-crumb-current">{crumbs[crumbs.length - 1]}</span>
          </nav>
          <h1 className="docs-title">{page.title}</h1>
          <p className="docs-description">{page.description}</p>
          {segments.map((segment, part) => (
            <Fragment key={`${page.slug}#${part}`}>
              {segment.kind === 'demo' ? (
                <DocsDemo scene={segment.scene} />
              ) : (
                <DocsMarkdown components={markdownComponents}>{segment.content}</DocsMarkdown>
              )}
            </Fragment>
          ))}
          <nav className="docs-prev-next" aria-label={t('docs.pagination.label')}>
            {prev ? (
              <a className="docs-pager prev" href={docsPath(prev.slug)} onClick={(event) => { event.preventDefault(); navigate(prev.slug); }}>
                <IconArrowLeftLine size={15} />
                <span><small>{t('docs.pager.prev')}</small>{prev.title}</span>
              </a>
            ) : <span />}
            {next ? (
              <a className="docs-pager next" href={docsPath(next.slug)} onClick={(event) => { event.preventDefault(); navigate(next.slug); }}>
                <span><small>{t('docs.pager.next')}</small>{next.title}</span>
                <IconArrowRightLine size={15} />
              </a>
            ) : null}
          </nav>
        </main>

        <aside className="docs-toc" aria-label={t('docs.toc.label')}>
          {toc.length ? (
            <>
              <p className="docs-toc-title">{t('docs.toc.label')}</p>
              <ul>
                {toc.map((entry) => (
                  <li key={entry.id} className={entry.depth === 3 ? 'depth-3' : undefined}>
                    <a href={`#${entry.id}`} className={activeHeading === entry.id ? 'active' : undefined}
                      onClick={(event) => {
                        event.preventDefault();
                        document.getElementById(entry.id)?.scrollIntoView({ behavior: 'smooth' });
                        window.history.replaceState(null, '', `#${entry.id}`);
                      }}>
                      {entry.text}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </aside>
      </div>

      {drawerOpen ? (
        <div className="docs-nav-overlay" role="presentation" onClick={() => setDrawerOpen(false)} />
      ) : null}
    </div>
  );
}
