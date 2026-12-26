import type { SearchLanguage } from '../../shared/domain.ts';
import type { Place } from '../../shared/schemas.ts';

export interface Pass {
  label: string;
  keywords: string[];
  language: SearchLanguage;
  depth: number;
  zoom: number;
  latitude: number | null;
  longitude: number | null;
}

export interface PlanInput {
  category: string;
  city: string;
  country: string;
  place: Place | null;
  target: number;
  languages: SearchLanguage[];
}

const BROAD_CATEGORIES = [
  'restaurant',
  'cafe',
  'bar',
  'bakery',
  'hotel',
  'hair salon',
  'barber shop',
  'beauty salon',
  'dentist',
  'physiotherapist',
  'veterinarian',
  'optician',
  'gym',
  'pharmacy',
  'medical clinic',
  'psychologist',
  'plumber',
  'electrician',
  'construction company',
  'roofing contractor',
  'painter',
  'carpenter',
  'locksmith',
  'cleaning service',
  'auto repair shop',
  'car wash',
  'tire shop',
  'car rental',
  'driving school',
  'moving company',
  'furniture store',
  'hardware store',
  'accountant',
  'lawyer',
  'architect',
  'real estate agency',
  'insurance agency',
  'travel agency',
  'photographer',
  'print shop',
  'clothing store',
  'jewelry store',
  'florist',
  'pet store',
  'tailor',
  'event venue',
  'language school',
  'interior designer',
];
const GENERIC = new Set([
  '',
  'all',
  'any',
  'business',
  'businesses',
  'company',
  'companies',
  'all businesses',
]);
const KEYWORDS_PER_PASS = 8;
const TILE_KM = 2.4;
const MAX_PASSES = 240;

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

function ringsFor(population: number): number {
  if (population < 20_000) return 1;
  if (population < 250_000) return 2;
  if (population < 1_000_000) return 3;
  return 5;
}

interface Tile {
  label: string;
  latitude: number;
  longitude: number;
}

/** Concentric rings of map centres, nearest first, so early passes cover the densest streets. */
export function tilesAround(place: Pick<Place, 'latitude' | 'longitude' | 'population'>): Tile[] {
  const tiles: Tile[] = [];
  const kmPerLongitudeDegree = 111.32 * Math.max(0.2, Math.cos((place.latitude * Math.PI) / 180));
  for (let ring = 1; ring <= ringsFor(place.population); ring++) {
    const count = ring * 6;
    for (let i = 0; i < count; i++) {
      const bearing = (i / count) * 2 * Math.PI;
      const km = ring * TILE_KM;
      tiles.push({
        label: `${km.toFixed(0)} km ${COMPASS[Math.round((i / count) * 8) % 8]}`,
        latitude: place.latitude + (Math.cos(bearing) * km) / 110.57,
        longitude: place.longitude + (Math.sin(bearing) * km) / kmPerLongitudeDegree,
      });
    }
  }
  return tiles;
}

const chunk = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

export function buildPlan({ category, city, country, place, target, languages }: PlanInput): Pass[] {
  const subject = category.trim();
  const broad = GENERIC.has(subject.toLowerCase());
  const groups = broad ? chunk(BROAD_CATEGORIES, KEYWORDS_PER_PASS) : [[subject]];
  const where = `${city}, ${country}`;
  const passes: Pass[] = [];

  const add = (label: string, keywords: string[], depth: number, zoom: number, at: Tile | Place | null) => {
    for (const language of languages) {
      passes.push({
        label,
        keywords,
        language,
        depth,
        zoom,
        latitude: at?.latitude ?? null,
        longitude: at?.longitude ?? null,
      });
    }
  };

  const depth = broad ? (target <= 100 ? 3 : 6) : target <= 30 ? 5 : 10;
  for (const group of groups) {
    add(
      'City centre',
      group.map((keyword) => `${keyword} in ${where}`),
      depth,
      13,
      place,
    );
  }

  if (place) {
    for (const tile of tilesAround(place)) {
      for (const group of groups) add(tile.label, group, broad ? 3 : 5, 14, tile);
    }
  } else {
    // Without coordinates, wording is the only lever for shifting the map around the city.
    const phrases = ['near the centre of', ...COMPASS].map((area) => `${area} ${where}`);
    for (const area of phrases)
      for (const group of groups)
        add(
          area,
          group.map((keyword) => `${keyword} ${area}`),
          5,
          13,
          null,
        );
  }
  return passes.slice(0, MAX_PASSES);
}
