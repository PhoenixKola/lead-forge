import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';

export function useDebounced<T>(value: T, delay = 200): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

const TYPING = 'input, textarea, select, [contenteditable="true"]';
const OVERLAY = '[role="dialog"], [role="menu"], [role="listbox"]';

/** Single-key shortcuts that stay out of the way while typing or while an overlay is open. */
export function useHotkeys(keys: Record<string, (event: KeyboardEvent) => void>, enabled = true): void {
  const latest = useRef(keys);
  latest.current = keys;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      if ((event.target as Element).closest?.(TYPING) || document.querySelector(OVERLAY)) return;
      const handler = latest.current[event.key.length === 1 ? event.key.toLowerCase() : event.key];
      if (!handler) return;
      event.preventDefault();
      handler(event);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}

/** The open lead is part of the URL, so the panel works from every page and survives a reload. */
export function useOpenLead(): [string | null, (id: string | null) => void] {
  const [params, setParams] = useSearchParams();
  return [
    params.get('lead'),
    (id) =>
      setParams((previous) => {
        const next = new URLSearchParams(previous);
        if (id) next.set('lead', id);
        else next.delete('lead');
        return next;
      }),
  ];
}
