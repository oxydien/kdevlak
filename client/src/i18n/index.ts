import { createSignal } from 'solid-js';
import { csCz } from './cs-cz';
import { enUs } from './en-us';
import type { Locale, TranslationDict } from './types';

export type { Locale, TranslationDict };

const DICTS: Record<Locale, TranslationDict> = {
  'en-us': enUs,
  'cs-cz': csCz,
};

export const AVAILABLE_LOCALES: { id: Locale; label: string }[] = [
  { id: 'cs-cz', label: 'CZ' },
  { id: 'en-us', label: 'EN' },
];

const STORAGE_KEY = 'kdevlak.locale';

function detectInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'cs-cz';
  const saved = window.localStorage.getItem(STORAGE_KEY) as Locale | null;
  if (saved && saved in DICTS) return saved;
  const nav = window.navigator.language.toLowerCase();
  return nav.startsWith('cs') ? 'cs-cz' : 'en-us';
}

const [locale, setLocaleSignal] = createSignal<Locale>(detectInitialLocale());

export function getLocale(): Locale {
  return locale();
}

export function setLocale(next: Locale): void {
  setLocaleSignal(next);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, next);
  }
}

export function t<K extends keyof TranslationDict>(
  key: K,
  params?: Record<string, string | number>,
): string {
  const dict = DICTS[locale()];
  let text: string = dict[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(`{${k}}`, String(v));
    }
  }
  return text;
}
