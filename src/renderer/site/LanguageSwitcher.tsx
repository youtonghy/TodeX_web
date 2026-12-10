import { IconGlobalLine } from '@/components/foundations/icons/icons';
import { Select, SelectItem } from '@/components/base/select/select';
import { cx } from '@/utils/cx';
import { isLocale, LOCALE_LABELS, SUPPORTED_LOCALES, setLocalePreference, useLocale, useT } from '../i18n';

type LanguageSwitcherProps = {
  className?: string;
  /** Classes for the trigger button; /docs styles the default one in docs.css. */
  triggerClassName?: string;
  popoverClassName?: string;
  /** Classes for the language name next to the globe (hide it for an icon-only trigger). */
  valueClassName?: string;
};

export function LanguageSwitcher({ className, triggerClassName = 'language-select-trigger', popoverClassName = 'website-select-popover', valueClassName }: LanguageSwitcherProps) {
  const t = useT();
  const locale = useLocale();
  return (
    <Select aria-label={t('common.language')} selectedKey={locale} onSelectionChange={(value) => { if (typeof value === 'string' && isLocale(value)) setLocalePreference(value); }}
      className={cx('language-select', className)} triggerClassName={triggerClassName} popoverClassName={popoverClassName}
      renderValue={({ selectedText }) => <><IconGlobalLine size={16} aria-hidden /><span className={cx('language-select-value', valueClassName)}>{selectedText}</span></>}>
      {SUPPORTED_LOCALES.map((item) => <SelectItem key={item} id={item} textValue={LOCALE_LABELS[item]}>{LOCALE_LABELS[item]}</SelectItem>)}
    </Select>
  );
}
