import { IconArrowRightUpLine } from '@/components/foundations/icons/icons';
import { ButtonLink } from '@/components/base/buttons/button';
import { cx } from '@/utils/cx';
import { useT } from '../../i18n';
import { Eyebrow, monoLabel, sectionLede, sectionTitle } from './ui';

export function Closing() {
  const t = useT();
  return (
    <section className="relative flex flex-col items-center gap-4 border-b border-separator-border bg-background-secondary-default px-5 py-20 text-center md:py-24">
      <Eyebrow className="bg-background-primary-default">THE NEXT CHAPTER IS YOURS</Eyebrow>
      <h2 className={sectionTitle}>{t('site.closing.title')}</h2>
      <p className={sectionLede}>{t('site.closing.body')}</p>
      <ButtonLink href="/app" trailingIcon={IconArrowRightUpLine} className="mt-3">{t('site.closing.cta')}</ButtonLink>
      <span aria-hidden className={cx(monoLabel, 'absolute bottom-6 left-8 max-sm:hidden')}>IDEA → BUILD → WHAT'S NEXT?</span>
    </section>
  );
}
