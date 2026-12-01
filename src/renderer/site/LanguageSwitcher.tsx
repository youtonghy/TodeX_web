import { IconGlobalLine } from '@/components/foundations/icons/icons';
import { Select, SelectItem } from '@/components/base/select/select';
import { isLocale, LOCALE_LABELS, SUPPORTED_LOCALES, setLocalePreference, useLocale, useT } from '../i18n';

export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const t = useT();
  const locale = useLocale();
  return (
    <Select aria-label={t('common.language')} selectedKey={locale} onSelectionChange={(value) => { if (typeof value === 'string' && isLocale(value)) setLocalePreference(value); }}
      className={`language-select${className ? ` ${className}` : ''}`} triggerClassName="language-select-trigger" popoverClassName="website-select-popover"
      renderValue={({ selectedText }) => <><IconGlobalLine size={16} aria-hidden /><span className="language-select-value">{selectedText}</span></>}>
      {SUPPORTED_LOCALES.map((item) => <SelectItem key={item} id={item} textValue={LOCALE_LABELS[item]}>{LOCALE_LABELS[item]}</SelectItem>)}
    </Select>
  );
}
