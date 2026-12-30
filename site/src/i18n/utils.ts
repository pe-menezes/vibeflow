import en from './en';
import ptBr from './pt-br';

const translations = { en, 'pt-br': ptBr } as const;

export type Locale = keyof typeof translations;

export function useTranslations(lang: Locale) {
  return translations[lang];
}
