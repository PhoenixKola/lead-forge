import type { LeadPoint } from '@shared/types.ts';
import type { FeatureCollection } from 'geojson';
import {
  type GeoJSONSource,
  LngLatBounds,
  Map as MapLibre,
  NavigationControl,
  Popup,
  setWorkerUrl,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';
import { useTheme } from '../lib/theme.ts';

setWorkerUrl(workerUrl);

export interface Tile {
  latitude: number;
  longitude: number;
  state: 'done' | 'active' | 'planned';
}

interface Props {
  points: LeadPoint[];
  tiles?: Tile[];
  selected?: string | null;
  onSelect: (id: string) => void;
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const pointData = (points: LeadPoint[]): FeatureCollection => ({
  type: 'FeatureCollection',
  features: points.map(({ id, name, category, score, latitude, longitude }) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [longitude!, latitude!] },
    properties: { id, name, category, score },
  })),
});

const tileData = (tiles: Tile[]): FeatureCollection => ({
  type: 'FeatureCollection',
  features: tiles.map(({ latitude, longitude, state }) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [longitude, latitude] },
    properties: { state },
  })),
});

function addLayers(map: MapLibre) {
  const heat: [number, string][] = [
    [45, css('--heat-1')],
    [65, css('--heat-2')],
    [80, css('--heat-3')],
  ];
  map.addSource('tiles', { type: 'geojson', data: tileData([]) });
  map.addSource('leads', {
    type: 'geojson',
    data: pointData([]),
    cluster: true,
    clusterRadius: 38,
    clusterMaxZoom: 13,
  });
  map.addLayer({
    id: 'tiles',
    type: 'circle',
    source: 'tiles',
    paint: {
      // 1.2 km at the equator-independent zoom scale: doubles with every zoom level, like the map itself.
      'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 8, 5, 16, 1280],
      'circle-color': css('--ember'),
      'circle-opacity': ['match', ['get', 'state'], 'active', 0.22, 'done', 0.07, 0],
      'circle-stroke-color': ['match', ['get', 'state'], 'planned', css('--line-strong'), css('--ember')],
      'circle-stroke-width': ['match', ['get', 'state'], 'active', 2, 1],
      'circle-stroke-opacity': ['match', ['get', 'state'], 'active', 1, 'done', 0.45, 0.5],
    },
  });
  map.addLayer({
    id: 'clusters',
    type: 'circle',
    source: 'leads',
    filter: ['has', 'point_count'],
    paint: {
      'circle-color': css('--raised'),
      'circle-stroke-color': css('--ember'),
      'circle-stroke-width': 2,
      'circle-radius': ['step', ['get', 'point_count'], 14, 25, 19, 100, 25],
    },
  });
  map.addLayer({
    id: 'cluster-count',
    type: 'symbol',
    source: 'leads',
    filter: ['has', 'point_count'],
    layout: {
      'text-field': ['get', 'point_count_abbreviated'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12,
      'text-allow-overlap': true,
    },
    paint: { 'text-color': css('--ink') },
  });
  map.addLayer({
    id: 'leads',
    type: 'circle',
    source: 'leads',
    filter: ['!', ['has', 'point_count']],
    paint: {
      'circle-color': ['step', ['get', 'score'], css('--heat-0'), ...heat.flat()] as never,
      'circle-radius': ['interpolate', ['linear'], ['get', 'score'], 20, 5, 90, 9],
      'circle-stroke-color': css('--panel'),
      'circle-stroke-width': 1.5,
    },
  });
}

export default function LeadMap({ points, tiles = [], selected, onSelect }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibre | null>(null);
  const latest = useRef({ points, tiles, onSelect });
  latest.current = { points, tiles, onSelect };
  const framed = useRef('');
  const theme = useTheme();

  const sync = () => {
    const current = map.current;
    const leads = current?.getSource<GeoJSONSource>('leads');
    if (!current || !leads) return;
    const { points, tiles } = latest.current;
    leads.setData(pointData(points));
    current.getSource<GeoJSONSource>('tiles')?.setData(tileData(tiles));

    const spots = tiles.length ? tiles : points;
    const first = spots[0];
    if (!first) return;
    // Reframe for a different set of leads or another search, but not for every lead that streams in.
    const frame = tiles.length
      ? `${first.latitude},${first.longitude},${tiles.length}`
      : `${points.length}:${points[0]!.id}`;
    if (frame === framed.current) return;
    const bounds = new LngLatBounds();
    for (const spot of spots) bounds.extend([spot.longitude!, spot.latitude!]);
    current.fitBounds(bounds, { padding: 60, maxZoom: 14, animate: framed.current !== '', duration: 700 });
    framed.current = frame;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: the map is rebuilt only when the basemap theme changes
  useEffect(() => {
    const instance = new MapLibre({
      container: container.current!,
      style: `https://tiles.openfreemap.org/styles/${theme === 'dark' ? 'dark' : 'positron'}`,
      center: [12, 43],
      zoom: 4,
      attributionControl: { compact: true },
    });
    map.current = instance;
    framed.current = '';
    instance.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const popup = new Popup({ closeButton: false, closeOnClick: false, offset: 12 });

    instance.on('load', () => {
      addLayers(instance);
      sync();
    });
    instance.on('click', 'leads', (event) => {
      const id = event.features?.[0]?.properties.id;
      if (id) latest.current.onSelect(String(id));
    });
    instance.on('click', 'clusters', async (event) => {
      const feature = event.features?.[0];
      if (feature?.geometry.type !== 'Point') return;
      const zoom = await instance
        .getSource<GeoJSONSource>('leads')!
        .getClusterExpansionZoom(feature.properties.cluster_id);
      instance.easeTo({ center: feature.geometry.coordinates as [number, number], zoom });
    });
    instance.on('mousemove', 'leads', (event) => {
      const feature = event.features?.[0];
      if (feature?.geometry.type !== 'Point') return;
      const { name, category, score } = feature.properties;
      const content = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = name;
      content.append(title, document.createElement('br'), `${category || 'No category'}, heat ${score}`);
      popup
        .setLngLat(feature.geometry.coordinates as [number, number])
        .setDOMContent(content)
        .addTo(instance);
    });
    instance.on('mouseleave', 'leads', () => popup.remove());
    for (const layer of ['leads', 'clusters']) {
      instance.on('mouseenter', layer, () => {
        instance.getCanvas().style.cursor = 'pointer';
      });
      instance.on('mouseleave', layer, () => {
        instance.getCanvas().style.cursor = '';
      });
    }
    return () => {
      map.current = null;
      instance.remove();
    };
  }, [theme]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: sync reads the latest values through refs
  useEffect(sync, [points, tiles]);

  useEffect(() => {
    const point = selected && latest.current.points.find((item) => item.id === selected);
    if (point) map.current?.easeTo({ center: [point.longitude!, point.latitude!] });
  }, [selected]);

  return <div ref={container} className="h-full w-full" />;
}
