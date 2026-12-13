import rawWorldCountries from 'world-countries';
import type { WorldCountry } from './types.ts';

function iso2ToFlagEmoji(code: string): string {
  const upper = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper)) return '🌍';
  const codePoints = [...upper].map((ch) => 127397 + ch.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}

const DIAL_CODE_OVERRIDES: Record<string, string> = {
  AQ: '+672',
  DO: '+1-809',
  EH: '+212',
  HM: '',
  KZ: '+7',
  PR: '+1-787',
  RU: '+7',
  SH: '+290',
  VA: '+379',
};

function computeDialCode(entry: (typeof rawWorldCountries)[number]): string {
  const code = entry.cca2.toUpperCase();
  if (Object.prototype.hasOwnProperty.call(DIAL_CODE_OVERRIDES, code)) {
    return DIAL_CODE_OVERRIDES[code];
  }
  const root = entry.idd?.root || '';
  const suffixes = entry.idd?.suffixes || [];
  if (!root) return '';
  if (root === '+1' && suffixes.length > 5) return '+1';
  if (suffixes.length === 1) return `${root}${suffixes[0]}`;
  if (suffixes.length > 1) return `${root}${suffixes[0]}`;
  return root;
}

export const WORLD_COUNTRIES: WorldCountry[] = rawWorldCountries
  .map((entry) => {
    const code = entry.cca2.toUpperCase();
    const name = (entry.translations?.fra?.common || entry.name.common).trim();
    const officialName = (entry.translations?.fra?.official || entry.name.official).trim();
    const flagEmoji = entry.flag && entry.flag.trim() ? entry.flag : iso2ToFlagEmoji(code);
    const dialCode = computeDialCode(entry);

    return {
      code,
      iso3: entry.cca3.toUpperCase(),
      name,
      official_name: officialName,
      flag_emoji: flagEmoji,
      dial_code: dialCode,
    };
  })
  .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));

export const WORLD_COUNTRIES_BY_CODE = new Map<string, WorldCountry>(
  WORLD_COUNTRIES.map((c) => [c.code.toUpperCase(), c])
);

export function findWorldCountryByCode(code?: string | null): WorldCountry | undefined {
  if (!code) return undefined;
  return WORLD_COUNTRIES_BY_CODE.get(code.trim().toUpperCase());
}
