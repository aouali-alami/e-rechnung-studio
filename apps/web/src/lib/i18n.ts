import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next, useTranslation } from 'react-i18next';
import { de } from '../locales/de';
import { en } from '../locales/en';
import type { AppLocale } from './format';

/** German is the default; English for browsers that do not prefer German. */
void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { de: { translation: de }, en: { translation: en } },
    fallbackLng: 'de',
    supportedLngs: ['de', 'en'],
    nonExplicitSupportedLngs: true,
    interpolation: { escapeValue: false },
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: 'ers-language',
      caches: ['localStorage'],
    },
  });

i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language.startsWith('en') ? 'en' : 'de';
});

/** The current language as used for number and date formatting. */
export function useLocale(): AppLocale {
  const { i18n: instance } = useTranslation();
  return instance.language?.startsWith('en') ? 'en' : 'de';
}

export default i18n;
