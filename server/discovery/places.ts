import { z } from 'zod';
import type { Place } from '../../shared/schemas.ts';

const responseSchema = z.object({
  results: z
    .array(
      z.object({
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
        country: z.string().default(''),
        admin1: z.string().default(''),
        population: z.number().default(0),
        feature_code: z.string().default(''),
      }),
    )
    .default([]),
});

const cache = new Map<string, Place[]>();

/** City lookup through Open-Meteo's free, key-less geocoder (GeoNames data). Only the typed place name is sent. */
export async function searchPlaces(term: string): Promise<Place[]> {
  const key = term.trim().toLowerCase();
  if (key.length < 2) return [];
  const cached = cache.get(key);
  if (cached) return cached;

  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({
    name: term.trim(),
    count: '10',
    language: 'en',
    format: 'json',
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Place lookup failed (${response.status})`);

  const places = responseSchema
    .parse(await response.json())
    .results.filter((item) => item.country && item.feature_code.startsWith('PPL'))
    .sort((a, b) => b.population - a.population)
    .slice(0, 7)
    .map(({ name, admin1, country, latitude, longitude, population }) => ({
      name,
      region: admin1,
      country,
      latitude,
      longitude,
      population,
    }));
  if (cache.size > 500) cache.clear();
  cache.set(key, places);
  return places;
}

export async function locate(city: string, country: string): Promise<Place | null> {
  const places = await searchPlaces(city).catch(() => []);
  return places.find((place) => place.country.toLowerCase() === country.trim().toLowerCase()) ?? null;
}
