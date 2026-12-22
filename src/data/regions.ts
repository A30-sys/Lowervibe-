export type MacroRegion =
  | 'Africa'
  | 'Americas'
  | 'Asia'
  | 'Europe'
  | 'Middle East'
  | 'Oceania'
  | 'Global';

export interface WorldRegionOption {
  name: string;
  code: string;
  macroRegion: MacroRegion;
}

export const ALL_COUNTRIES: WorldRegionOption[] = [
  // A
  { name: 'Afghanistan', code: 'AFG', macroRegion: 'Asia' },
  { name: 'Albania', code: 'AL', macroRegion: 'Europe' },
  { name: 'Algeria', code: 'DZ', macroRegion: 'Africa' },
  { name: 'American Samoa', code: 'AS', macroRegion: 'Oceania' },
  { name: 'Andorra', code: 'AD', macroRegion: 'Europe' },
  { name: 'Angola', code: 'AO', macroRegion: 'Africa' },
  { name: 'Anguilla', code: 'AI', macroRegion: 'Americas' },
  { name: 'Antigua and Barbuda', code: 'AG', macroRegion: 'Americas' },
  { name: 'Argentina', code: 'AR', macroRegion: 'Americas' },
  { name: 'Armenia', code: 'AM', macroRegion: 'Asia' },
  { name: 'Aruba', code: 'AW', macroRegion: 'Americas' },
  { name: 'Australia', code: 'AU', macroRegion: 'Oceania' },
  { name: 'Austria', code: 'AT', macroRegion: 'Europe' },
  { name: 'Azerbaijan', code: 'AZ', macroRegion: 'Asia' },
  // B
  { name: 'Bahamas', code: 'BS', macroRegion: 'Americas' },
  { name: 'Bahrain', code: 'BH', macroRegion: 'Middle East' },
  { name: 'Bangladesh', code: 'BD', macroRegion: 'Asia' },
  { name: 'Barbados', code: 'BB', macroRegion: 'Americas' },
  { name: 'Belarus', code: 'BY', macroRegion: 'Europe' },
  { name: 'Belgium', code: 'BE', macroRegion: 'Europe' },
  { name: 'Belize', code: 'BZ', macroRegion: 'Americas' },
  { name: 'Benin', code: 'BJ', macroRegion: 'Africa' },
  { name: 'Bermuda', code: 'BM', macroRegion: 'Americas' },
  { name: 'Bhutan', code: 'BT', macroRegion: 'Asia' },
  { name: 'Bolivia', code: 'BO', macroRegion: 'Americas' },
  { name: 'Bosnia and Herzegovina', code: 'BA', macroRegion: 'Europe' },
  { name: 'Botswana', code: 'BW', macroRegion: 'Africa' },
  { name: 'Brazil', code: 'BR', macroRegion: 'Americas' },
  { name: 'Brunei', code: 'BN', macroRegion: 'Asia' },
  { name: 'Bulgaria', code: 'BG', macroRegion: 'Europe' },
  { name: 'Burkina Faso', code: 'BF', macroRegion: 'Africa' },
  { name: 'Burundi', code: 'BI', macroRegion: 'Africa' },
  // C
  { name: 'Cabo Verde', code: 'CV', macroRegion: 'Africa' },
  { name: 'Cambodia', code: 'KH', macroRegion: 'Asia' },
  { name: 'Cameroon', code: 'CM', macroRegion: 'Africa' },
  { name: 'Canada', code: 'CA', macroRegion: 'Americas' },
  { name: 'Cayman Islands', code: 'KY', macroRegion: 'Americas' },
  { name: 'Central African Republic', code: 'CF', macroRegion: 'Africa' },
  { name: 'Chad', code: 'TD', macroRegion: 'Africa' },
  { name: 'Chile', code: 'CL', macroRegion: 'Americas' },
  { name: 'China', code: 'CN', macroRegion: 'Asia' },
  { name: 'Colombia', code: 'CO', macroRegion: 'Americas' },
  { name: 'Comoros', code: 'KM', macroRegion: 'Africa' },
  { name: 'Congo', code: 'CG', macroRegion: 'Africa' },
  { name: 'Cook Islands', code: 'CK', macroRegion: 'Oceania' },
  { name: 'Costa Rica', code: 'CR', macroRegion: 'Americas' },
  { name: 'Croatia', code: 'HR', macroRegion: 'Europe' },
  { name: 'Cuba', code: 'CU', macroRegion: 'Americas' },
  { name: 'Curacao', code: 'CW', macroRegion: 'Americas' },
  { name: 'Cyprus', code: 'CY', macroRegion: 'Europe' },
  { name: 'Czech Republic', code: 'CZ', macroRegion: 'Europe' },
  // D
  { name: 'DR Congo', code: 'CD', macroRegion: 'Africa' },
  { name: 'Denmark', code: 'DK', macroRegion: 'Europe' },
  { name: 'Djibouti', code: 'DJ', macroRegion: 'Africa' },
  { name: 'Dominica', code: 'DM', macroRegion: 'Americas' },
  { name: 'Dominican Republic', code: 'DO', macroRegion: 'Americas' },
  // E
  { name: 'Ecuador', code: 'EC', macroRegion: 'Americas' },
  { name: 'Egypt', code: 'EG', macroRegion: 'Africa' },
  { name: 'El Salvador', code: 'SV', macroRegion: 'Americas' },
  { name: 'Equatorial Guinea', code: 'GQ', macroRegion: 'Africa' },
  { name: 'Eritrea', code: 'ER', macroRegion: 'Africa' },
  { name: 'Estonia', code: 'EE', macroRegion: 'Europe' },
  { name: 'Eswatini', code: 'SZ', macroRegion: 'Africa' },
  { name: 'Ethiopia', code: 'ET', macroRegion: 'Africa' },
  // F
  { name: 'Faroe Islands', code: 'FO', macroRegion: 'Europe' },
  { name: 'Fiji', code: 'FJ', macroRegion: 'Oceania' },
  { name: 'Finland', code: 'FI', macroRegion: 'Europe' },
  { name: 'France', code: 'FR', macroRegion: 'Europe' },
  { name: 'French Guiana', code: 'GF', macroRegion: 'Americas' },
  { name: 'French Polynesia', code: 'PF', macroRegion: 'Oceania' },
  // G
  { name: 'Gabon', code: 'GA', macroRegion: 'Africa' },
  { name: 'Gambia', code: 'GM', macroRegion: 'Africa' },
  { name: 'Georgia', code: 'GE', macroRegion: 'Asia' },
  { name: 'Germany', code: 'DE', macroRegion: 'Europe' },
  { name: 'Ghana', code: 'GH', macroRegion: 'Africa' },
  { name: 'Gibraltar', code: 'GI', macroRegion: 'Europe' },
  { name: 'Greece', code: 'GR', macroRegion: 'Europe' },
  { name: 'Greenland', code: 'GLD', macroRegion: 'Americas' },
  { name: 'Grenada', code: 'GD', macroRegion: 'Americas' },
  { name: 'Guadeloupe', code: 'GP', macroRegion: 'Americas' },
  { name: 'Guam', code: 'GU', macroRegion: 'Oceania' },
  { name: 'Guatemala', code: 'GT', macroRegion: 'Americas' },
  { name: 'Guinea', code: 'GN', macroRegion: 'Africa' },
  { name: 'Guinea-Bissau', code: 'GW', macroRegion: 'Africa' },
  { name: 'Guyana', code: 'GY', macroRegion: 'Americas' },
  // H
  { name: 'Haiti', code: 'HT', macroRegion: 'Americas' },
  { name: 'Honduras', code: 'HN', macroRegion: 'Americas' },
  { name: 'Hong Kong', code: 'HK', macroRegion: 'Asia' },
  { name: 'Hungary', code: 'HU', macroRegion: 'Europe' },
  // I
  { name: 'Iceland', code: 'IS', macroRegion: 'Europe' },
  { name: 'India', code: 'IN', macroRegion: 'Asia' },
  { name: 'Indonesia', code: 'ID', macroRegion: 'Asia' },
  { name: 'Iran', code: 'IR', macroRegion: 'Middle East' },
  { name: 'Iraq', code: 'IQ', macroRegion: 'Middle East' },
  { name: 'Ireland', code: 'IE', macroRegion: 'Europe' },
  { name: 'Israel', code: 'IL', macroRegion: 'Middle East' },
  { name: 'Italy', code: 'IT', macroRegion: 'Europe' },
  { name: 'Ivory Coast', code: 'CI', macroRegion: 'Africa' },
  // J
  { name: 'Jamaica', code: 'JM', macroRegion: 'Americas' },
  { name: 'Japan', code: 'JP', macroRegion: 'Asia' },
  { name: 'Jordan', code: 'JO', macroRegion: 'Middle East' },
  // K
  { name: 'Kazakhstan', code: 'KZ', macroRegion: 'Asia' },
  { name: 'Kenya', code: 'KE', macroRegion: 'Africa' },
  { name: 'Kiribati', code: 'KI', macroRegion: 'Oceania' },
  { name: 'Kosovo', code: 'XK', macroRegion: 'Europe' },
  { name: 'Kuwait', code: 'KW', macroRegion: 'Middle East' },
  { name: 'Kyrgyzstan', code: 'KG', macroRegion: 'Asia' },
  // L
  { name: 'Laos', code: 'LA', macroRegion: 'Asia' },
  { name: 'Latvia', code: 'LV', macroRegion: 'Europe' },
  { name: 'Lebanon', code: 'LB', macroRegion: 'Middle East' },
  { name: 'Lesotho', code: 'LS', macroRegion: 'Africa' },
  { name: 'Liberia', code: 'LR', macroRegion: 'Africa' },
  { name: 'Libya', code: 'LY', macroRegion: 'Africa' },
  { name: 'Liechtenstein', code: 'LI', macroRegion: 'Europe' },
  { name: 'Lithuania', code: 'LT', macroRegion: 'Europe' },
  { name: 'Luxembourg', code: 'LU', macroRegion: 'Europe' },
  // M
  { name: 'Macau', code: 'MO', macroRegion: 'Asia' },
  { name: 'Madagascar', code: 'MG', macroRegion: 'Africa' },
  { name: 'Malawi', code: 'MW', macroRegion: 'Africa' },
  { name: 'Malaysia', code: 'MY', macroRegion: 'Asia' },
  { name: 'Maldives', code: 'MV', macroRegion: 'Asia' },
  { name: 'Mali', code: 'ML', macroRegion: 'Africa' },
  { name: 'Malta', code: 'MT', macroRegion: 'Europe' },
  { name: 'Marshall Islands', code: 'MH', macroRegion: 'Oceania' },
  { name: 'Martinique', code: 'MQ', macroRegion: 'Americas' },
  { name: 'Mauritania', code: 'MR', macroRegion: 'Africa' },
  { name: 'Mauritius', code: 'MU', macroRegion: 'Africa' },
  { name: 'Mexico', code: 'MX', macroRegion: 'Americas' },
  { name: 'Micronesia', code: 'FM', macroRegion: 'Oceania' },
  { name: 'Moldova', code: 'MD', macroRegion: 'Europe' },
  { name: 'Monaco', code: 'MC', macroRegion: 'Europe' },
  { name: 'Mongolia', code: 'MN', macroRegion: 'Asia' },
  { name: 'Montenegro', code: 'ME', macroRegion: 'Europe' },
  { name: 'Morocco', code: 'MA', macroRegion: 'Africa' },
  { name: 'Mozambique', code: 'MZ', macroRegion: 'Africa' },
  { name: 'Myanmar', code: 'MM', macroRegion: 'Asia' },
  // N
  { name: 'Namibia', code: 'NA', macroRegion: 'Africa' },
  { name: 'Nauru', code: 'NR', macroRegion: 'Oceania' },
  { name: 'Nepal', code: 'NP', macroRegion: 'Asia' },
  { name: 'Netherlands', code: 'NL', macroRegion: 'Europe' },
  { name: 'New Caledonia', code: 'NC', macroRegion: 'Oceania' },
  { name: 'New Zealand', code: 'NZ', macroRegion: 'Oceania' },
  { name: 'Nicaragua', code: 'NI', macroRegion: 'Americas' },
  { name: 'Niger', code: 'NE', macroRegion: 'Africa' },
  { name: 'Nigeria', code: 'NG', macroRegion: 'Africa' },
  { name: 'North Korea', code: 'KP', macroRegion: 'Asia' },
  { name: 'North Macedonia', code: 'MK', macroRegion: 'Europe' },
  { name: 'Norway', code: 'NO', macroRegion: 'Europe' },
  // O
  { name: 'Oman', code: 'OM', macroRegion: 'Middle East' },
  // P
  { name: 'Pakistan', code: 'PK', macroRegion: 'Asia' },
  { name: 'Palau', code: 'PW', macroRegion: 'Oceania' },
  { name: 'Palestine', code: 'PS', macroRegion: 'Middle East' },
  { name: 'Panama', code: 'PA', macroRegion: 'Americas' },
  { name: 'Papua New Guinea', code: 'PG', macroRegion: 'Oceania' },
  { name: 'Paraguay', code: 'PY', macroRegion: 'Americas' },
  { name: 'Peru', code: 'PE', macroRegion: 'Americas' },
  { name: 'Philippines', code: 'PH', macroRegion: 'Asia' },
  { name: 'Poland', code: 'PL', macroRegion: 'Europe' },
  { name: 'Portugal', code: 'PT', macroRegion: 'Europe' },
  { name: 'Puerto Rico', code: 'PR', macroRegion: 'Americas' },
  // Q
  { name: 'Qatar', code: 'QA', macroRegion: 'Middle East' },
  // R
  { name: 'Reunion', code: 'RE', macroRegion: 'Africa' },
  { name: 'Romania', code: 'RO', macroRegion: 'Europe' },
  { name: 'Russia', code: 'RU', macroRegion: 'Europe' },
  { name: 'Rwanda', code: 'RW', macroRegion: 'Africa' },
  // S
  { name: 'Saint Kitts and Nevis', code: 'KN', macroRegion: 'Americas' },
  { name: 'Saint Lucia', code: 'LC', macroRegion: 'Americas' },
  { name: 'Saint Vincent and the Grenadines', code: 'VC', macroRegion: 'Americas' },
  { name: 'Samoa', code: 'WS', macroRegion: 'Oceania' },
  { name: 'San Marino', code: 'SM', macroRegion: 'Europe' },
  { name: 'Sao Tome and Principe', code: 'ST', macroRegion: 'Africa' },
  { name: 'Saudi Arabia', code: 'SA', macroRegion: 'Middle East' },
  { name: 'Senegal', code: 'SN', macroRegion: 'Africa' },
  { name: 'Serbia', code: 'RS', macroRegion: 'Europe' },
  { name: 'Seychelles', code: 'SC', macroRegion: 'Africa' },
  { name: 'Sierra Leone', code: 'SL', macroRegion: 'Africa' },
  { name: 'Singapore', code: 'SG', macroRegion: 'Asia' },
  { name: 'Slovakia', code: 'SK', macroRegion: 'Europe' },
  { name: 'Slovenia', code: 'SI', macroRegion: 'Europe' },
  { name: 'Solomon Islands', code: 'SB', macroRegion: 'Oceania' },
  { name: 'Somalia', code: 'SO', macroRegion: 'Africa' },
  { name: 'South Africa', code: 'ZA', macroRegion: 'Africa' },
  { name: 'South Korea', code: 'KR', macroRegion: 'Asia' },
  { name: 'South Sudan', code: 'SS', macroRegion: 'Africa' },
  { name: 'Spain', code: 'ES', macroRegion: 'Europe' },
  { name: 'Sri Lanka', code: 'LK', macroRegion: 'Asia' },
  { name: 'Sudan', code: 'SD', macroRegion: 'Africa' },
  { name: 'Suriname', code: 'SR', macroRegion: 'Americas' },
  { name: 'Sweden', code: 'SE', macroRegion: 'Europe' },
  { name: 'Switzerland', code: 'CH', macroRegion: 'Europe' },
  { name: 'Syria', code: 'SY', macroRegion: 'Middle East' },
  // T
  { name: 'Taiwan', code: 'TW', macroRegion: 'Asia' },
  { name: 'Tajikistan', code: 'TJ', macroRegion: 'Asia' },
  { name: 'Tanzania', code: 'TZ', macroRegion: 'Africa' },
  { name: 'Thailand', code: 'TH', macroRegion: 'Asia' },
  { name: 'Timor-Leste', code: 'TL', macroRegion: 'Asia' },
  { name: 'Togo', code: 'TG', macroRegion: 'Africa' },
  { name: 'Tonga', code: 'TO', macroRegion: 'Oceania' },
  { name: 'Trinidad and Tobago', code: 'TT', macroRegion: 'Americas' },
  { name: 'Tunisia', code: 'TN', macroRegion: 'Africa' },
  { name: 'Turkey', code: 'TR', macroRegion: 'Middle East' },
  { name: 'Turkmenistan', code: 'TM', macroRegion: 'Asia' },
  { name: 'Tuvalu', code: 'TV', macroRegion: 'Oceania' },
  // U
  { name: 'Uganda', code: 'UG', macroRegion: 'Africa' },
  { name: 'Ukraine', code: 'UA', macroRegion: 'Europe' },
  { name: 'United Arab Emirates', code: 'AE', macroRegion: 'Middle East' },
  { name: 'United Kingdom', code: 'GB', macroRegion: 'Europe' },
  { name: 'United States', code: 'US', macroRegion: 'Americas' },
  { name: 'Uruguay', code: 'UY', macroRegion: 'Americas' },
  { name: 'Uzbekistan', code: 'UZ', macroRegion: 'Asia' },
  // V
  { name: 'Vanuatu', code: 'VU', macroRegion: 'Oceania' },
  { name: 'Vatican City', code: 'VA', macroRegion: 'Europe' },
  { name: 'Venezuela', code: 'VE', macroRegion: 'Americas' },
  { name: 'Vietnam', code: 'VN', macroRegion: 'Asia' },
  // W
  { name: 'Western Sahara', code: 'EH', macroRegion: 'Africa' },
  // Y
  { name: 'Yemen', code: 'YE', macroRegion: 'Middle East' },
  // Z
  { name: 'Zambia', code: 'ZM', macroRegion: 'Africa' },
  { name: 'Zimbabwe', code: 'ZW', macroRegion: 'Africa' },
];

// Keep canonical 2-letter ISO code lookup for reverse geocoding & navigator.language
const ISO2_OVERRIDES: Record<string, string> = {
  AF: 'Afghanistan',
  GL: 'Greenland',
};

const COUNTRY_ALIASES: Record<string, string> = {
  usa: 'United States',
  us: 'United States',
  'u.s.': 'United States',
  'u.s.a.': 'United States',
  'united states of america': 'United States',
  uk: 'United Kingdom',
  'u.k.': 'United Kingdom',
  'great britain': 'United Kingdom',
  england: 'United Kingdom',
  scotland: 'United Kingdom',
  wales: 'United Kingdom',
  uae: 'United Arab Emirates',
  'u.a.e.': 'United Arab Emirates',
  drc: 'DR Congo',
  'democratic republic of the congo': 'DR Congo',
  'congo-kinshasa': 'DR Congo',
  'congo (kinshasa)': 'DR Congo',
  'republic of the congo': 'Congo',
  'congo-brazzaville': 'Congo',
  "cote d'ivoire": 'Ivory Coast',
  'côte d’ivoire': 'Ivory Coast',
  'côte d\'ivoire': 'Ivory Coast',
  'cape verde': 'Cabo Verde',
  swaziland: 'Eswatini',
  czechia: 'Czech Republic',
  turkiye: 'Turkey',
  'türkiye': 'Turkey',
  burma: 'Myanmar',
  'east timor': 'Timor-Leste',
  'republic of korea': 'South Korea',
  'korea, republic of': 'South Korea',
  'korea, south': 'South Korea',
  "democratic people's republic of korea": 'North Korea',
  'russian federation': 'Russia',
  'viet nam': 'Vietnam',
  'brunei darussalam': 'Brunei',
  'lao pdr': 'Laos',
  'syrian arab republic': 'Syria',
  'islamic republic of iran': 'Iran',
  'iran, islamic republic of': 'Iran',
  'state of palestine': 'Palestine',
  'palestinian territory': 'Palestine',
  'bolivia (plurinational state of)': 'Bolivia',
  'venezuela (bolivarian republic of)': 'Venezuela',
  'tanzania, united republic of': 'Tanzania',
  'republic of moldova': 'Moldova',
  'holy see': 'Vatican City',
  'curaçao': 'Curacao',
  'réunion': 'Reunion',
  'são tomé and príncipe': 'Sao Tome and Principe',
  'st. lucia': 'Saint Lucia',
  'st lucia': 'Saint Lucia',
  'st. kitts and nevis': 'Saint Kitts and Nevis',
  'st. vincent and the grenadines': 'Saint Vincent and the Grenadines',
  'macao': 'Macau',
  'holland': 'Netherlands',
  'the netherlands': 'Netherlands',
  'the gambia': 'Gambia',
  'the bahamas': 'Bahamas',
  'macedonia': 'North Macedonia',
};

export const AFRICAN_COUNTRIES: WorldRegionOption[] = ALL_COUNTRIES.filter(
  (c) => c.macroRegion === 'Africa'
);

export const MACRO_REGIONS: MacroRegion[] = [
  'Africa',
  'Americas',
  'Asia',
  'Europe',
  'Middle East',
  'Oceania',
  'Global',
];

export const DISPLAY_MACRO_REGIONS: Exclude<MacroRegion, 'Global'>[] = [
  'Africa',
  'Americas',
  'Asia',
  'Europe',
  'Middle East',
  'Oceania',
];

export const WORLD_REGIONS: WorldRegionOption[] = [
  ...ALL_COUNTRIES,
  { name: 'Africa', code: 'AF', macroRegion: 'Global' },
  { name: 'Global', code: 'GL', macroRegion: 'Global' },
];

export const REGION_LIST: string[] = [
  'Global',
  ...ALL_COUNTRIES.map((r) => r.name),
  'Africa',
];

export const COUNTRIES_LIST: string[] = REGION_LIST;

export function getRegionNames(): string[] {
  return ALL_COUNTRIES.map((r) => r.name);
}

export function getCountriesByMacroRegion(macroRegion: Exclude<MacroRegion, 'Global'>): WorldRegionOption[] {
  return ALL_COUNTRIES.filter((c) => c.macroRegion === macroRegion);
}

export function findCountryByIsoCode(rawCode?: string | null): WorldRegionOption | undefined {
  if (!rawCode) return undefined;
  const code = rawCode.trim().toUpperCase();
  if (!code) return undefined;
  if (ISO2_OVERRIDES[code]) {
    const targetName = ISO2_OVERRIDES[code];
    return ALL_COUNTRIES.find((c) => c.name === targetName);
  }
  return ALL_COUNTRIES.find((c) => c.code === code);
}

export function findRegionOption(value?: string | null): WorldRegionOption | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  if (!normalized) return undefined;

  if (normalized === 'global' || normalized === 'worldwide' || normalized === 'world' || normalized === 'all regions') {
    return { name: 'Global', code: 'GL', macroRegion: 'Global' };
  }
  if (normalized === 'africa' || normalized === 'all africa') {
    return { name: 'Africa', code: 'AF', macroRegion: 'Global' };
  }

  const aliasTarget = COUNTRY_ALIASES[normalized];
  if (aliasTarget) {
    return ALL_COUNTRIES.find((r) => r.name === aliasTarget);
  }

  // Exact name or ISO code match first (avoid substring collisions like "Niger" inside "Nigeria" or "Oman" inside "Romania")
  const exact = WORLD_REGIONS.find(
    (r) =>
      r.name.toLowerCase() === normalized ||
      r.code.toLowerCase() === normalized
  );
  if (exact) return exact;

  // Check ISO-2 override (e.g. "AF" -> Afghanistan when specifically looking up country codes)
  const iso2Match = ISO2_OVERRIDES[normalized.toUpperCase()];
  if (iso2Match && normalized.length === 2) {
    return ALL_COUNTRIES.find((c) => c.name === iso2Match);
  }

  // Longest-name word-boundary match for strings like "Nsanje, Malawi" or "London, United Kingdom"
  const byLengthDesc = [...ALL_COUNTRIES].sort((a, b) => b.name.length - a.name.length);
  const byName = byLengthDesc.find((r) => containsWholePhrase(normalized, r.name.toLowerCase()));
  if (byName) return byName;

  // Check comma-separated segments (from right to left) for aliases or ISO codes like "London, UK" or "Austin, USA"
  if (normalized.includes(',')) {
    const segments = normalized.split(',').map((s) => s.trim()).filter(Boolean).reverse();
    for (const seg of segments) {
      const segAlias = COUNTRY_ALIASES[seg];
      if (segAlias) {
        return ALL_COUNTRIES.find((r) => r.name === segAlias);
      }
      const segIsoOverride = seg.length === 2 ? ISO2_OVERRIDES[seg.toUpperCase()] : undefined;
      if (segIsoOverride) {
        return ALL_COUNTRIES.find((c) => c.name === segIsoOverride);
      }
      const segCode = ALL_COUNTRIES.find((r) => r.code.toLowerCase() === seg);
      if (segCode) return segCode;
    }
  }

  return undefined;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  if (haystack === needle) return true;
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(needle)}($|[^\\p{L}\\p{N}])`, 'u');
  return pattern.test(haystack);
}

export function getCountryMacroRegion(value?: string | null): MacroRegion {
  return findRegionOption(value)?.macroRegion || 'Global';
}

export function matchesLocationFilter(itemLocation?: string | null, selectedCountry?: string | null): boolean {
  if (!selectedCountry || selectedCountry === 'Global' || selectedCountry === 'All Regions') {
    return true;
  }
  if (!itemLocation) return false;

  const hay = itemLocation.trim().toLowerCase();
  if (!hay) return false;

  const resolvedItem = findRegionOption(itemLocation);

  if (selectedCountry === 'Africa') {
    return (
      hay === 'africa' ||
      resolvedItem?.macroRegion === 'Africa' ||
      AFRICAN_COUNTRIES.some((c) => containsWholePhrase(hay, c.name.toLowerCase()) || hay === c.code.toLowerCase())
    );
  }
  if (DISPLAY_MACRO_REGIONS.includes(selectedCountry as Exclude<MacroRegion, 'Global'>)) {
    const macro = selectedCountry as Exclude<MacroRegion, 'Global'>;
    const regionCountries = getCountriesByMacroRegion(macro);
    return (
      hay === macro.toLowerCase() ||
      resolvedItem?.macroRegion === macro ||
      regionCountries.some((c) => containsWholePhrase(hay, c.name.toLowerCase()) || hay === c.code.toLowerCase())
    );
  }

  const target = selectedCountry.trim().toLowerCase();
  if (hay === target) {
    return true;
  }

  const selectedOpt = findRegionOption(selectedCountry);
  if (selectedOpt && resolvedItem) {
    return resolvedItem.name === selectedOpt.name;
  }

  if (containsWholePhrase(hay, target)) {
    return true;
  }
  if (selectedOpt && (hay === selectedOpt.code.toLowerCase() || hay.endsWith(`, ${selectedOpt.code.toLowerCase()}`))) {
    return true;
  }
  return false;
}

const TIMEZONE_TO_COUNTRY: Array<[string, string]> = [
  // Africa
  ['Blantyre', 'Malawi'],
  ['Lilongwe', 'Malawi'],
  ['Lagos', 'Nigeria'],
  ['Johannesburg', 'South Africa'],
  ['Nairobi', 'Kenya'],
  ['Accra', 'Ghana'],
  ['Dar_es_Salaam', 'Tanzania'],
  ['Kampala', 'Uganda'],
  ['Lusaka', 'Zambia'],
  ['Harare', 'Zimbabwe'],
  ['Kigali', 'Rwanda'],
  ['Maputo', 'Mozambique'],
  ['Gaborone', 'Botswana'],
  ['Windhoek', 'Namibia'],
  ['Luanda', 'Angola'],
  ['Addis_Ababa', 'Ethiopia'],
  ['Dakar', 'Senegal'],
  ['Abidjan', 'Ivory Coast'],
  ['Douala', 'Cameroon'],
  ['Kinshasa', 'DR Congo'],
  ['Lubumbashi', 'DR Congo'],
  ['Cairo', 'Egypt'],
  ['Casablanca', 'Morocco'],
  ['Tunis', 'Tunisia'],
  ['Algiers', 'Algeria'],
  ['Tripoli', 'Libya'],
  ['Khartoum', 'Sudan'],
  ['Maseru', 'Lesotho'],
  ['Mbabane', 'Eswatini'],
  ['Antananarivo', 'Madagascar'],
  ['Mauritius', 'Mauritius'],
  // Americas
  ['New_York', 'United States'],
  ['Chicago', 'United States'],
  ['Denver', 'United States'],
  ['Los_Angeles', 'United States'],
  ['Phoenix', 'United States'],
  ['Anchorage', 'United States'],
  ['Honolulu', 'United States'],
  ['Detroit', 'United States'],
  ['Indiana', 'United States'],
  ['Toronto', 'Canada'],
  ['Vancouver', 'Canada'],
  ['Montreal', 'Canada'],
  ['Edmonton', 'Canada'],
  ['Winnipeg', 'Canada'],
  ['Halifax', 'Canada'],
  ['Mexico_City', 'Mexico'],
  ['Cancun', 'Mexico'],
  ['Tijuana', 'Mexico'],
  ['Monterrey', 'Mexico'],
  ['Sao_Paulo', 'Brazil'],
  ['Rio_Branco', 'Brazil'],
  ['Manaus', 'Brazil'],
  ['Fortaleza', 'Brazil'],
  ['Recife', 'Brazil'],
  ['Bahia', 'Brazil'],
  ['Buenos_Aires', 'Argentina'],
  ['Santiago', 'Chile'],
  ['Bogota', 'Colombia'],
  ['Lima', 'Peru'],
  ['Caracas', 'Venezuela'],
  ['Quito', 'Ecuador'],
  ['Montevideo', 'Uruguay'],
  ['Asuncion', 'Paraguay'],
  ['La_Paz', 'Bolivia'],
  ['Jamaica', 'Jamaica'],
  ['Port-au-Prince', 'Haiti'],
  ['Santo_Domingo', 'Dominican Republic'],
  ['Havana', 'Cuba'],
  ['Puerto_Rico', 'Puerto Rico'],
  ['Panama', 'Panama'],
  ['Costa_Rica', 'Costa Rica'],
  ['Guatemala', 'Guatemala'],
  ['Port_of_Spain', 'Trinidad and Tobago'],
  ['Barbados', 'Barbados'],
  // Europe
  ['London', 'United Kingdom'],
  ['Dublin', 'Ireland'],
  ['Paris', 'France'],
  ['Berlin', 'Germany'],
  ['Madrid', 'Spain'],
  ['Lisbon', 'Portugal'],
  ['Rome', 'Italy'],
  ['Amsterdam', 'Netherlands'],
  ['Brussels', 'Belgium'],
  ['Zurich', 'Switzerland'],
  ['Vienna', 'Austria'],
  ['Stockholm', 'Sweden'],
  ['Oslo', 'Norway'],
  ['Copenhagen', 'Denmark'],
  ['Helsinki', 'Finland'],
  ['Warsaw', 'Poland'],
  ['Prague', 'Czech Republic'],
  ['Budapest', 'Hungary'],
  ['Bucharest', 'Romania'],
  ['Sofia', 'Bulgaria'],
  ['Athens', 'Greece'],
  ['Belgrade', 'Serbia'],
  ['Zagreb', 'Croatia'],
  ['Kyiv', 'Ukraine'],
  ['Kiev', 'Ukraine'],
  ['Moscow', 'Russia'],
  ['Istanbul', 'Turkey'],
  ['Reykjavik', 'Iceland'],
  ['Bratislava', 'Slovakia'],
  ['Ljubljana', 'Slovenia'],
  ['Vilnius', 'Lithuania'],
  ['Riga', 'Latvia'],
  ['Tallinn', 'Estonia'],
  ['Luxembourg', 'Luxembourg'],
  ['Malta', 'Malta'],
  ['Nicosia', 'Cyprus'],
  ['Tirane', 'Albania'],
  ['Skopje', 'North Macedonia'],
  ['Sarajevo', 'Bosnia and Herzegovina'],
  ['Podgorica', 'Montenegro'],
  ['Chisinau', 'Moldova'],
  ['Minsk', 'Belarus'],
  // Middle East & Asia
  ['Dubai', 'United Arab Emirates'],
  ['Riyadh', 'Saudi Arabia'],
  ['Qatar', 'Qatar'],
  ['Kuwait', 'Kuwait'],
  ['Bahrain', 'Bahrain'],
  ['Muscat', 'Oman'],
  ['Amman', 'Jordan'],
  ['Beirut', 'Lebanon'],
  ['Jerusalem', 'Israel'],
  ['Baghdad', 'Iraq'],
  ['Tehran', 'Iran'],
  ['Kolkata', 'India'],
  ['Calcutta', 'India'],
  ['Karachi', 'Pakistan'],
  ['Dhaka', 'Bangladesh'],
  ['Colombo', 'Sri Lanka'],
  ['Kathmandu', 'Nepal'],
  ['Shanghai', 'China'],
  ['Beijing', 'China'],
  ['Chongqing', 'China'],
  ['Hong_Kong', 'Hong Kong'],
  ['Macau', 'Macau'],
  ['Taipei', 'Taiwan'],
  ['Tokyo', 'Japan'],
  ['Seoul', 'South Korea'],
  ['Singapore', 'Singapore'],
  ['Kuala_Lumpur', 'Malaysia'],
  ['Bangkok', 'Thailand'],
  ['Jakarta', 'Indonesia'],
  ['Makassar', 'Indonesia'],
  ['Jayapura', 'Indonesia'],
  ['Manila', 'Philippines'],
  ['Ho_Chi_Minh', 'Vietnam'],
  ['Saigon', 'Vietnam'],
  ['Hanoi', 'Vietnam'],
  ['Phnom_Penh', 'Cambodia'],
  ['Yangon', 'Myanmar'],
  ['Rangoon', 'Myanmar'],
  ['Almaty', 'Kazakhstan'],
  ['Tashkent', 'Uzbekistan'],
  ['Baku', 'Azerbaijan'],
  ['Tbilisi', 'Georgia'],
  ['Yerevan', 'Armenia'],
  ['Kabul', 'Afghanistan'],
  ['Ulaanbaatar', 'Mongolia'],
  // Oceania
  ['Sydney', 'Australia'],
  ['Melbourne', 'Australia'],
  ['Brisbane', 'Australia'],
  ['Perth', 'Australia'],
  ['Adelaide', 'Australia'],
  ['Hobart', 'Australia'],
  ['Darwin', 'Australia'],
  ['Auckland', 'New Zealand'],
  ['Fiji', 'Fiji'],
  ['Port_Moresby', 'Papua New Guinea'],
  ['Apia', 'Samoa'],
  ['Tongatapu', 'Tonga'],
];

export function detectDefaultCountry(): string {
  try {
    const saved = localStorage.getItem('lowervibe_user_country');
    if (saved && saved.trim()) {
      const normalized = findRegionOption(saved);
      return normalized ? normalized.name : saved.trim();
    }

    if (typeof navigator !== 'undefined') {
      const lang = navigator.language || '';
      const parts = lang.split('-');
      const regionCode = parts.length > 1 ? parts[parts.length - 1].toUpperCase() : '';
      if (regionCode) {
        const match = findCountryByIsoCode(regionCode);
        if (match) return match.name;
      }

      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      for (const [token, country] of TIMEZONE_TO_COUNTRY) {
        if (tz.includes(token)) return country;
      }
    }
  } catch {
    // ignore storage/intl read errors
  }
  return 'Global';
}
