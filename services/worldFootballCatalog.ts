/**
 * Catalogue géographique mondial pour DRABO73 VIP PRONOS V4.0.4
 * Classement déterministe des vraies compétitions football-data.org V4 par continent, pays et championnat.
 * ZÉRO DONNÉE FICTIVE : ne crée jamais de compétition ni de match inexistant.
 */

export const WORLD_CONTINENTS = [
  'Europe',
  'Afrique',
  'Asie',
  'Amérique du Nord',
  'Amérique du Sud',
  'Océanie',
  'International'
] as const;

export type WorldContinent = (typeof WORLD_CONTINENTS)[number];

const EUROPE_AREAS = new Set([
  'europe', 'uefa', 'england', 'france', 'spain', 'italy', 'germany', 'portugal', 'netherlands',
  'belgium', 'scotland', 'wales', 'northern ireland', 'ireland', 'turkey', 'turkiye', 'greece',
  'russia', 'ukraine', 'poland', 'austria', 'switzerland', 'denmark', 'sweden', 'norway',
  'finland', 'iceland', 'croatia', 'serbia', 'czech republic', 'czechia', 'slovakia', 'slovenia',
  'hungary', 'romania', 'bulgaria', 'bosnia and herzegovina', 'montenegro', 'albania',
  'north macedonia', 'cyprus', 'israel', 'georgia', 'armenia', 'azerbaijan', 'kazakhstan',
  'belarus', 'estonia', 'latvia', 'lithuania', 'luxembourg', 'malta', 'moldova', 'andorra',
  'faroe islands', 'gibraltar', 'kosovo', 'liechtenstein', 'san marino', 'eng', 'fra', 'esp',
  'ita', 'deu', 'prt', 'nld', 'bel', 'sco', 'eur'
]);

const AFRICA_AREAS = new Set([
  'africa', 'caf', 'burkina faso', 'morocco', 'egypt', 'tunisia', 'algeria', 'senegal',
  'ivory coast', "cote d'ivoire", "côte d'ivoire", 'nigeria', 'ghana', 'cameroon',
  'south africa', 'mali', 'guinea', 'dr congo', 'democratic republic of the congo', 'congo',
  'gabon', 'angola', 'zambia', 'zimbabwe', 'tanzania', 'kenya', 'uganda', 'ethiopia',
  'sudan', 'libya', 'mauritania', 'niger', 'togo', 'benin', 'cape verde', 'cabo verde',
  'equatorial guinea', 'mozambique', 'namibia', 'madagascar', 'malawi', 'rwanda', 'burundi',
  'botswana', 'gambia', 'sierra leone', 'liberia', 'chad', 'comoros', 'djibouti', 'somalia',
  'eritrea', 'lesotho', 'eswatini', 'swaziland', 'mauritius', 'seychelles', 'south sudan',
  'bfa', 'mar', 'egy', 'tun', 'dza', 'sen', 'civ', 'nga', 'gha', 'cmr', 'zaf', 'mli', 'afr'
]);

const ASIA_AREAS = new Set([
  'asia', 'afc', 'japan', 'south korea', 'korea republic', 'north korea', 'china', 'china pr',
  'saudi arabia', 'qatar', 'united arab emirates', 'uae', 'iran', 'iraq', 'uzbekistan',
  'thailand', 'vietnam', 'indonesia', 'malaysia', 'singapore', 'philippines', 'india',
  'jordan', 'bahrain', 'kuwait', 'oman', 'syria', 'lebanon', 'palestine', 'yemen',
  'turkmenistan', 'kyrgyzstan', 'tajikistan', 'afghanistan', 'pakistan', 'bangladesh',
  'sri lanka', 'nepal', 'bhutan', 'maldives', 'myanmar', 'cambodia', 'laos', 'brunei',
  'hong kong', 'macau', 'chinese taipei', 'taiwan', 'mongolia', 'timor-leste', 'jpn', 'kor',
  'chn', 'sau', 'qat', 'are', 'irn', 'ind', 'asi'
]);

const NORTH_AMERICA_AREAS = new Set([
  'north america', 'central america', 'caribbean', 'concacaf', 'n/c america',
  'united states', 'usa', 'mexico', 'canada', 'costa rica', 'panama', 'jamaica',
  'honduras', 'el salvador', 'guatemala', 'nicaragua', 'belize', 'cuba', 'haiti',
  'dominican republic', 'trinidad and tobago', 'curacao', 'curaçao', 'suriname',
  'guyana', 'barbados', 'grenada', 'bermuda', 'puerto rico', 'antigua and barbuda',
  'saint kitts and nevis', 'saint lucia', 'saint vincent', 'martinique', 'guadeloupe',
  'aruba', 'bahamas', 'cayman islands', 'mex', 'can'
]);

const SOUTH_AMERICA_AREAS = new Set([
  'south america', 'conmebol', 'brazil', 'argentina', 'uruguay', 'colombia', 'chile',
  'peru', 'ecuador', 'paraguay', 'bolivia', 'venezuela', 'bra', 'arg', 'ury', 'col',
  'chl', 'per', 'ecu', 'pry', 'bol', 'ven', 'sam'
]);

const OCEANIA_AREAS = new Set([
  'oceania', 'ofc', 'australia', 'new zealand', 'fiji', 'papua new guinea',
  'solomon islands', 'vanuatu', 'new caledonia', 'tahiti', 'french polynesia',
  'samoa', 'american samoa', 'tonga', 'cook islands', 'tuvalu', 'kiribati',
  'aus', 'nzl', 'fji', 'oce'
]);

function normalizeToken(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function resolveContinentForArea(
  areaName?: string | null,
  areaCode?: string | null,
  competitionCode?: string | null,
  competitionName?: string | null
): WorldContinent {
  const code = String(competitionCode || '').trim().toUpperCase();
  const compName = normalizeToken(competitionName);
  const name = normalizeToken(areaName);
  const aCode = normalizeToken(areaCode);

  // Codes compétitions bien connus en priorité
  if (code === 'WC' || code === 'CWC' || code === 'OLY') return 'International';
  if (code === 'CL' || code === 'EL' || code === 'ECL' || code === 'EC' || code === 'UNL') return 'Europe';
  if (code === 'CLI' || code === 'CS' || code === 'CA' || code === 'BSA' || code === 'BSB') return 'Amérique du Sud';
  if (code === 'AFCON' || code === 'CAFCL' || code === 'BF1') return 'Afrique';
  if (code === 'ACL' || code === 'AC') return 'Asie';
  if (code === 'MLS' || code === 'GC' || code === 'CCL' || code === 'LMX') return 'Amérique du Nord';
  if (code === 'OFC' || code === 'ALEAGUE') return 'Océanie';

  for (const token of [name, aCode]) {
    if (!token) continue;
    if (token === 'world' || token === 'monde' || token === 'fifa' || token === 'international' || token === 'int') {
      return 'International';
    }
    if (EUROPE_AREAS.has(token)) return 'Europe';
    if (AFRICA_AREAS.has(token)) return 'Afrique';
    if (ASIA_AREAS.has(token)) return 'Asie';
    if (NORTH_AMERICA_AREAS.has(token)) return 'Amérique du Nord';
    if (SOUTH_AMERICA_AREAS.has(token)) return 'Amérique du Sud';
    if (OCEANIA_AREAS.has(token)) return 'Océanie';
  }

  if (compName.includes('libertadores') || compName.includes('sudamericana') || compName.includes('brasileir') || compName.includes('copa america')) {
    return 'Amérique du Sud';
  }
  if (compName.includes('caf') || compName.includes('africa') || compName.includes('afrique') || compName.includes('fasofoot')) {
    return 'Afrique';
  }
  if (compName.includes('afc') || compName.includes('asian') || compName.includes('asie')) {
    return 'Asie';
  }
  if (compName.includes('concacaf') || compName.includes('mls') || compName.includes('gold cup') || compName.includes('liga mx')) {
    return 'Amérique du Nord';
  }
  if (compName.includes('oceania') || compName.includes('ofc') || compName.includes('a-league')) {
    return 'Océanie';
  }
  if (compName.includes('uefa') || compName.includes('champions league') || compName.includes('europa') || compName.includes('premier league') || compName.includes('bundesliga') || compName.includes('serie a') || compName.includes('ligue 1') || compName.includes('laliga') || compName.includes('primera') || compName.includes('eredivisie') || compName.includes('championship')) {
    return 'Europe';
  }
  if (compName.includes('world cup') || compName.includes('coupe du monde') || compName.includes('fifa')) {
    return 'International';
  }

  return 'International';
}

export function normalizeContinentQuery(raw?: string | null): WorldContinent | 'ALL' {
  const norm = normalizeToken(raw);
  if (!norm || norm === 'all' || norm === 'tous' || norm === 'toutes' || norm === 'monde_entier') return 'ALL';
  if (norm === 'europe' || norm === 'eu' || norm === 'uefa') return 'Europe';
  if (norm === 'afrique' || norm === 'africa' || norm === 'af' || norm === 'caf') return 'Afrique';
  if (norm === 'asie' || norm === 'asia' || norm === 'as' || norm === 'afc') return 'Asie';
  if (norm === 'amerique du nord' || norm === 'north america' || norm === 'amer. nord' || norm === 'concacaf' || norm === 'na') {
    return 'Amérique du Nord';
  }
  if (norm === 'amerique du sud' || norm === 'south america' || norm === 'amer. sud' || norm === 'conmebol' || norm === 'sa') {
    return 'Amérique du Sud';
  }
  if (norm === 'oceanie' || norm === 'oceania' || norm === 'ofc' || norm === 'oc') return 'Océanie';
  if (norm === 'international' || norm === 'monde' || norm === 'world' || norm === 'fifa') return 'International';
  return 'ALL';
}

export function buildMatchGeoMeta(match: any): { continent: WorldContinent; country: string; areaCode: string } {
  const areaName = String(match?.area?.name || match?.competition?.area?.name || '').trim();
  const areaCode = String(match?.area?.code || match?.competition?.area?.code || '').trim().toUpperCase();
  const compCode = String(match?.competition?.code || '').trim().toUpperCase();
  const compName = String(match?.competition?.name || '').trim();
  const continent = resolveContinentForArea(areaName, areaCode, compCode, compName);
  const country = areaName || (continent === 'International' ? 'International' : continent);
  return { continent, country, areaCode };
}

export interface ContinentCoverageItem {
  continent: WorldContinent;
  competitionsCount: number;
  matchesCount: number;
  accessible: boolean;
}

export function buildContinentCoverage(
  competitions: Array<{ continent: WorldContinent; code: string }>,
  matchCountsByContinent?: Map<WorldContinent, number>
): ContinentCoverageItem[] {
  const compCounts = new Map<WorldContinent, number>();
  for (const c of competitions) {
    compCounts.set(c.continent, (compCounts.get(c.continent) || 0) + 1);
  }
  return WORLD_CONTINENTS.map((continent) => {
    const competitionsCount = compCounts.get(continent) || 0;
    const matchesCount = matchCountsByContinent?.get(continent) || 0;
    return {
      continent,
      competitionsCount,
      matchesCount,
      accessible: competitionsCount > 0 || matchesCount > 0
    };
  });
}

export function matchesGeoFilter(
  match: any,
  filters: { continent?: string; country?: string; competition?: string }
): boolean {
  const geo = buildMatchGeoMeta(match);
  const wantedContinent = normalizeContinentQuery(filters.continent);
  if (wantedContinent !== 'ALL' && geo.continent !== wantedContinent) return false;

  const wantedCountry = normalizeToken(filters.country);
  if (wantedCountry && wantedCountry !== 'all' && wantedCountry !== 'tous') {
    if (normalizeToken(geo.country) !== wantedCountry && normalizeToken(geo.areaCode) !== wantedCountry) {
      return false;
    }
  }

  const wantedComp = String(filters.competition || '').trim().toUpperCase();
  if (wantedComp && wantedComp !== 'ALL' && wantedComp !== 'TOUS' && wantedComp !== 'TOUTES') {
    const codes = wantedComp.split(',').map((s) => s.trim()).filter(Boolean);
    const mCode = String(match?.competition?.code || '').trim().toUpperCase();
    const mName = String(match?.competition?.name || '').trim().toUpperCase();
    if (!codes.some((c) => c === mCode || c === mName)) return false;
  }

  return true;
}
