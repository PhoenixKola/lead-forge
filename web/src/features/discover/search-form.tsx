import { SEARCH_LANGUAGES, type SearchLanguage } from '@shared/domain.ts';
import type { DiscoveryRequest, Place } from '@shared/schemas.ts';
import type { Batch, Health } from '@shared/types.ts';
import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import Radar from 'lucide-react/icons/radar';
import { useState } from 'react';
import { toast } from 'sonner';
import { api, toQuery } from '../../lib/api.ts';
import { count } from '../../lib/format.ts';
import { useDebounced } from '../../lib/hooks.ts';
import { refreshBatches, useFacets } from '../../lib/queries.ts';
import { Button } from '../../ui/button.tsx';
import { Combobox } from '../../ui/combobox.tsx';
import { Field, Input, Switch } from '../../ui/controls.tsx';
import { Panel } from '../../ui/layout.tsx';

const IDEAS = [
  'Dentist',
  'Barber shop',
  'Restaurant',
  'Plumber',
  'Electrician',
  'Beauty salon',
  'Gym',
  'Auto repair shop',
  'Construction company',
  'Real estate agency',
  'Lawyer',
  'Accountant',
  'Florist',
  'Hotel',
  'Photographer',
  'Cleaning service',
];
const TARGETS = [25, 50, 100, 250];

export function SearchForm({ health }: { health: Health | undefined }) {
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const [category, setCategory] = useState('');
  const [target, setTarget] = useState(50);
  const [languages, setLanguages] = useState<SearchLanguage[]>(['en']);
  const [noWebsite, setNoWebsite] = useState(true);
  const [mustHavePhone, setMustHavePhone] = useState(true);
  const [enrich, setEnrich] = useState(false);
  const { data: facets } = useFacets();

  const term = useDebounced(city.trim(), 250);
  const places = useQuery({
    queryKey: ['places', term],
    queryFn: () => api.get<Place[]>(`/discovery/places${toQuery({ q: term })}`),
    enabled: term.length >= 2 && !place,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const known = new Set([...IDEAS, ...(facets?.categories.map(({ value }) => value) ?? [])]);
  const ideas = [...known]
    .filter((idea) => idea.toLowerCase().includes(category.trim().toLowerCase()) && idea !== category)
    .slice(0, 8);

  const start = useMutation({
    mutationFn: (request: DiscoveryRequest) => api.post<Batch>('/discovery/batches', request),
    onSuccess: (batch) => {
      toast.success(`Searching ${batch.city}`);
      refreshBatches();
    },
    onError: (error) => toast.error(error.message),
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    start.mutate({
      city: city.trim(),
      country: country.trim(),
      place,
      category,
      target,
      languages,
      noWebsite,
      mustHavePhone,
      enrich,
    });
  };
  const toggleLanguage = (code: SearchLanguage) =>
    setLanguages((current) =>
      current.includes(code)
        ? current.length > 1
          ? current.filter((item) => item !== code)
          : current
        : [...current, code].slice(-4),
    );
  const ready = city.trim() && country.trim() && languages.length > 0 && target > 0;
  const offline = health && !health.scraper.online;

  return (
    <Panel>
      <form onSubmit={submit} className="p-5 sm:p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="What kind of business">
            <Combobox
              label="Business category"
              placeholder="Any business"
              value={category}
              onType={setCategory}
              onPick={setCategory}
              options={ideas}
              keyOf={(idea) => idea}
              render={(idea) => idea}
            />
          </Field>
          <Field label="Where">
            <Combobox
              label="City"
              placeholder="Type a city"
              value={city}
              onType={(text) => {
                setCity(text);
                setPlace(null);
              }}
              onPick={(picked) => {
                setPlace(picked);
                setCity(picked.name);
                setCountry(picked.country);
              }}
              options={place || term !== city.trim() ? [] : (places.data ?? [])}
              keyOf={(item) => `${item.latitude},${item.longitude}`}
              render={(item) => (
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate">
                    {item.name}{' '}
                    <span className="text-ink-2">
                      {[item.region, item.country].filter(Boolean).join(', ')}
                    </span>
                  </span>
                  {item.population > 0 && (
                    <span className="num text-sm text-ink-3">{count(item.population)}</span>
                  )}
                </span>
              )}
            />
          </Field>
        </div>
        {!place && city.trim().length >= 2 && (
          <Field label="Country" className="mt-4 md:w-1/2">
            <Input
              value={country}
              onChange={(event) => setCountry(event.target.value)}
              placeholder="Filled in when you pick a city above"
            />
          </Field>
        )}

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div className="space-y-4">
            <Switch
              checked={noWebsite}
              onChange={(on) => {
                setNoWebsite(on);
                if (on) setEnrich(false);
              }}
              label="Only businesses without a website"
              hint="A Facebook or Instagram page does not count as one."
            />
            <Switch checked={mustHavePhone} onChange={setMustHavePhone} label="Must have a phone number" />
            <Switch
              checked={enrich}
              onChange={(on) => {
                setEnrich(on);
                if (on) setNoWebsite(false);
              }}
              label="Read websites for email and Instagram"
              hint="Includes businesses that have a website. Slower."
            />
          </div>
          <div className="space-y-4">
            <div>
              <span className="mb-1.5 block text-sm font-medium text-ink-2">How many new leads</span>
              <div className="flex flex-wrap gap-1.5">
                {TARGETS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={target === value}
                    onClick={() => setTarget(value)}
                    className={clsx(
                      'num h-9 rounded-md border px-3.5',
                      target === value
                        ? 'border-ember bg-raised'
                        : 'border-line text-ink-2 hover:border-line-strong',
                    )}
                  >
                    {value}
                  </button>
                ))}
                <Input
                  type="number"
                  min={1}
                  max={5000}
                  aria-label="Custom number of leads"
                  value={target || ''}
                  onChange={(event) =>
                    setTarget(Math.min(5000, Math.max(0, Math.trunc(Number(event.target.value)))))
                  }
                  className="num !w-24"
                />
              </div>
            </div>
            <div>
              <span className="mb-1.5 block text-sm font-medium text-ink-2">Search Google Maps in</span>
              <div className="flex flex-wrap gap-1.5">
                {(Object.entries(SEARCH_LANGUAGES) as [SearchLanguage, string][]).map(([code, name]) => (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={languages.includes(code)}
                    onClick={() => toggleLanguage(code)}
                    className={clsx(
                      'h-8 rounded-md border px-3 text-sm',
                      languages.includes(code)
                        ? 'border-ember bg-raised'
                        : 'border-line text-ink-2 hover:border-line-strong',
                    )}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-line pt-5">
          <Button type="submit" variant="primary" size="lg" disabled={!ready || offline || start.isPending}>
            <Radar /> {start.isPending ? 'Starting…' : 'Start search'}
          </Button>
          {offline ? (
            <p className="text-ink-2">
              The scraper is offline. Start Docker Desktop, then run{' '}
              <code className="num rounded-sm bg-raised px-1.5 py-0.5 text-sm">npm run scraper:start</code>
            </p>
          ) : (
            <p className="text-ink-2">Leads appear as they are found. You can keep working while it runs.</p>
          )}
        </div>
      </form>
    </Panel>
  );
}
