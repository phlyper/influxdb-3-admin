import { useSettingsStore } from "../stores/settings";
import en from "./en";
import fr from "./fr";

export type TranslationKey = keyof typeof en;

const dictionaries = { en, fr } as const;

export function t(key: TranslationKey, lang: "en" | "fr"): string {
  return dictionaries[lang][key] ?? dictionaries.en[key] ?? key;
}

export function useI18n() {
  const language = useSettingsStore(state => state.language);
  const setLanguage = useSettingsStore(state => state.setLanguage);

  return {
    language,
    setLanguage,
    t: (key: TranslationKey) => t(key, language)
  };
}
