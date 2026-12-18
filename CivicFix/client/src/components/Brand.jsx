import React from 'react';
import { Languages, ChevronDown } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
export function Brand() {
  return <span className="brand"><img width="38" height="38" src="/icon.svg" alt="" />Civic<span>Fix</span></span>;
}
export function LanguageSwitch() {
  const { lang, changeLanguage, supportedLanguages, t } = useLanguage();
  return <label className="language-switch">
    <Languages size={17} /><span>{supportedLanguages.find(l => l.code === lang)?.nativeName}</span>
    <ChevronDown size={14} />
    <select aria-label={t('preferredLang')} value={lang} onChange={e => changeLanguage(e.target.value)}>
      {supportedLanguages.map(l => <option key={l.code} value={l.code} lang={l.code}>{l.nativeName}</option>)}
    </select>
  </label>;
}
