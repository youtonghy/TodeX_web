import { useEffect, useState } from 'react';
import { IconCheckLine, IconFileCopyLine } from '@/components/foundations/icons/icons';
import { IconAction } from '@/components/ui/icon-action';
import { cx } from '@/utils/cx';
import { useT } from '../../i18n';

/**
 * A shell command with a copy button; `label` names what gets copied. Short
 * commands stay on one line and scroll; `wrap` lets a long one break anywhere.
 */
export function CopyCommand({ command, label, wrap = false, className }: { command: string; label: string; wrap?: boolean; className?: string }) {
  const t = useT();
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (status === 'idle') return;
    const timer = window.setTimeout(() => setStatus('idle'), 2400);
    return () => clearTimeout(timer);
  }, [status]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };
  return (
    <div className={cx('relative flex gap-2 rounded-2lg border border-border-button-default bg-background-secondary-default py-1 ps-3 pe-1', wrap ? 'items-start' : 'items-center', className)}>
      <code className={cx('min-w-0 flex-1 py-1 font-mono text-body-2-regular text-text-primary', wrap ? 'break-all' : 'overflow-x-auto whitespace-nowrap')}>
        <span className="me-2 text-text-tertiary select-none">$</span>{command}
      </code>
      <IconAction size="sm" icon={status === 'copied' ? IconCheckLine : IconFileCopyLine} aria-label={status === 'copied' ? t('site.how.copy.copied') : label} onClick={copy} className="max-sm:size-10" />
      <span role="status" className={cx('absolute end-0 top-[calc(100%+4px)] text-caption-2-medium', status === 'failed' ? 'text-text-error-primary' : 'text-text-secondary')}>
        {status === 'copied' ? t('site.how.copy.done') : status === 'failed' ? t('site.how.copy.failed') : ''}
      </span>
    </div>
  );
}
