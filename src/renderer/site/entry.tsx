import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './website.css';
import { WebRetiredPage } from './WebRetiredPage';
import { Website } from './Website';

// Only /docs needs the docs content; the landing page does not ship it.
const DocsPage = lazy(() => import('./docs/DocsPage').then((module) => ({ default: module.DocsPage })));

const root = document.getElementById('root');
if (!root) throw new Error('root element missing');

// /docs renders the documentation shell; /app shows the retired public web notice.
const { pathname } = window.location;
const page = /^\/docs(?:\/|$)/.test(pathname)
  ? <Suspense fallback={null}><DocsPage /></Suspense>
  : /^\/app(?:\/|$)/.test(pathname)
    ? <WebRetiredPage />
    : <Website />;

createRoot(root).render(<StrictMode>{page}</StrictMode>);
