import { type CountryCode, getCountries, parsePhoneNumberFromString } from 'libphonenumber-js/max';
import type { PhoneType } from '../../shared/domain.ts';

const englishRegion = new Intl.DisplayNames(['en'], { type: 'region' });
const countryCodes = new Map<string, CountryCode>(
  getCountries().flatMap((code) => [
    [code.toLowerCase(), code] as const,
    [(englishRegion.of(code) ?? code).toLowerCase(), code] as const,
  ]),
);
for (const [alias, code] of [
  ['usa', 'US'],
  ['uk', 'GB'],
  ['england', 'GB'],
  ['turkey', 'TR'],
  ['czech republic', 'CZ'],
  ['north macedonia', 'MK'],
] as const) {
  countryCodes.set(alias, code);
}

export const countryCode = (country: string) => countryCodes.get(country.trim().toLowerCase());
export const countryName = (code: string) => {
  try {
    return englishRegion.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
};

export function classifyPhone(raw: string, country: string): { e164: string; type: PhoneType } {
  const parsed = raw.trim() ? parsePhoneNumberFromString(raw, countryCode(country)) : undefined;
  if (!parsed?.isPossible()) return { e164: '', type: 'unknown' };
  const type = parsed.getType();
  return {
    e164: parsed.number,
    type: type === 'MOBILE' ? 'mobile' : type === 'FIXED_LINE' ? 'landline' : 'unknown',
  };
}
