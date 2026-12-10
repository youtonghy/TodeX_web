import { IconCodeSSlashLine } from '@/components/foundations/icons/icons';
import { cx } from '@/utils/cx';
import { ProviderIcon } from '../../components/ProviderIcon';
import { useT } from '../../i18n';
import { monoLabel, sectionWidth } from './ui';

// Mirrors the backend provider drivers (TodeX_backend/src/provider); ACP is rendered separately with a generic icon.
const supportedAgents = [{ id: 'codex', label: 'Codex' }, { id: 'claude', label: 'Claude Code' }, { id: 'pi', label: 'Pi' }, { id: 'grok', label: 'Grok Build' }, { id: 'devin', label: 'Devin' }, { id: 'opencode', label: 'OpenCode' }, { id: 'antigravity', label: 'Antigravity' }, { id: 'deepseek-harness', label: 'DeepSeek Harness' }, { id: 'omp', label: 'omp' }];

const wordmark = 'flex items-center gap-2 whitespace-nowrap text-title-3-medium text-text-secondary';

export function Providers() {
  const t = useT();
  return (
    <section aria-label={t('site.providers.label')} className={cx(sectionWidth, 'mt-6')}>
      <div className="flex flex-col items-center gap-6 border-b border-separator-border py-10 md:flex-row md:gap-12">
        <p className={cx(monoLabel, 'shrink-0 text-center md:text-start')}>YOUR FAVORITE AGENTS.<br className="max-md:hidden" /> <span className="text-text-disabled">ONE CONNECTED WORKSPACE.</span></p>
        {/* Two copies of the row scroll as one loop; reduced motion shows one wrapped row instead. */}
        <div className="group w-full min-w-0 flex-1 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)] motion-reduce:[mask-image:none]">
          <div className="flex w-max animate-[provider-marquee_32s_linear_infinite] group-hover:[animation-play-state:paused] motion-reduce:w-auto motion-reduce:animate-none">
            {[false, true].map((duplicate) => (
              <div key={String(duplicate)} aria-hidden={duplicate || undefined} className={cx('flex items-center gap-14 pe-14 motion-reduce:flex-1 motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-x-10 motion-reduce:gap-y-5 motion-reduce:pe-0', duplicate && 'motion-reduce:hidden')}>
                {supportedAgents.map((provider) => <span key={provider.id} className={wordmark}><ProviderIcon provider={provider.id} className="size-6" />{provider.label}</span>)}
                <span className={wordmark}><IconCodeSSlashLine size={24} aria-hidden /> ACP</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
