import { useEffect, useRef, useState } from 'react';
import { Chip } from '@/components/base/badges/chip';
import { cx } from '@/utils/cx';
import { useLocale, useT } from '../../i18n';
import brand from '../../assets/brand/t-icon-light.png';
import { DEMO_PATH, demoFrameSize, type DemoPlaybackMessage } from '../../demo/playback';
import { cardSurface, monoLabel, sectionWidth } from './ui';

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
  return (
    <iframe ref={frameRef} src={`${DEMO_PATH}?lang=${locale}&autoplay`} title="TodeX" loading="lazy" inert onLoad={() => setLoaded(true)}
      className={cx('pointer-events-none absolute top-0 left-0 origin-top-left border-0 transition-opacity duration-500 ease-out', loaded ? 'opacity-100' : 'opacity-0')}
      style={{ width: size.width, height: size.height, transform: `scale(${scale})` }} />
  );
}

function PreviewWindow() {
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
  return (
    <div className={cx(cardSurface, 'overflow-hidden shadow-xl')}>
      <div className="flex h-10 items-center justify-between gap-4 border-b border-separator-border bg-background-secondary-default px-4 text-caption-1-medium text-text-secondary">
        <div className="flex shrink-0 items-center gap-1.5 sm:w-28" aria-hidden>
          <i className="size-2.5 rounded-full bg-background-quaternary-default" />
          <i className="size-2.5 rounded-full bg-background-quaternary-default" />
          <i className="size-2.5 rounded-full bg-background-quaternary-default" />
        </div>
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
          <img src={brand} alt="" className="size-4 mix-blend-multiply" />
          <span className="text-text-primary">TodeX</span>
          <span className="text-text-tertiary max-sm:hidden">/</span>
          <span className="truncate max-sm:hidden">your next big idea</span>
        </span>
        <span className="flex shrink-0 justify-end sm:w-28"><Chip variant="caption" color="soft">{t('site.preview.demoLabel')}</Chip></span>
      </div>
      <div ref={stageRef} role="img" aria-label={t('site.preview.ariaLabel')} className="relative aspect-[1440/880] w-full overflow-hidden bg-background-primary-default"
        style={width ? { height: Math.round(size.height * width / size.width), aspectRatio: 'auto' } : undefined}>
        {width ? <DemoFrame key={locale} width={width} /> : null}
      </div>
    </div>
  );
}

export function WorkbenchPreview() {
  const t = useT();
  return (
    <section id="workspace" aria-label={t('site.preview.sectionLabel')} className={sectionWidth}>
      <PreviewWindow />
      <div className="flex items-center justify-center gap-6 pt-5 sm:justify-between">
        <span className={cx(monoLabel, 'inline-flex items-center gap-2')}><span aria-hidden className="size-1.5 rounded-full bg-accent-500" />ONE WORKSPACE. EVERY POSSIBILITY.</span>
        <p className="text-caption-1-regular text-text-tertiary max-sm:hidden">{t('site.preview.caption')}</p>
      </div>
    </section>
  );
}
