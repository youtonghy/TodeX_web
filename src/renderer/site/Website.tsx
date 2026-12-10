import { useEffect } from 'react';
import '@fontsource-variable/inter';
import { useLocale, useT } from '../i18n';
import { Closing } from './home/Closing';
import { Downloads } from './home/Downloads';
import { Hero } from './home/Hero';
import { HowItWorks } from './home/HowItWorks';
import { Navigation } from './home/Navigation';
import { Possibilities } from './home/Possibilities';
import { PrivacyPromise } from './home/PrivacyPromise';
import { Providers } from './home/Providers';
import { SiteFooter } from './home/SiteFooter';
import { WorkbenchPreview } from './home/WorkbenchPreview';

// The landing page, built from BoardUI components and tokens like the
// workbench it advertises. Each section lives in ./home.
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
  return (
    <div className="website relative isolate flow-root min-h-dvh overflow-clip bg-background-full font-sans text-text-primary antialiased">
      <a href="#main-content" className="absolute top-2.5 left-4 z-50 -translate-y-[150%] rounded-lg border border-border-button-default bg-background-primary-default px-4 py-2.5 text-body-medium shadow-dropdown focus:translate-y-0">{t('site.skip')}</a>
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[56rem] bg-linear-to-b from-background-secondary-default to-transparent" />
      <Navigation />
      <main id="main-content">
        <Hero />
        <WorkbenchPreview />
        <Providers />
        <Possibilities />
        <HowItWorks />
        <PrivacyPromise />
        <Downloads />
        <Closing />
      </main>
      <SiteFooter />
    </div>
  );
}
