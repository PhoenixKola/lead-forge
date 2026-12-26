import type { Lead } from '@shared/types.ts';

const DAY = 86_400_000;
const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export const count = (value: number) => value.toLocaleString('en');
export const plural = (value: number, one: string, many = `${one}s`) =>
  `${count(value)} ${value === 1 ? one : many}`;

export const dateTime = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

export const fullDate = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));

/** "Today 14:00", "Tomorrow", "3 days late", "12 Jan". */
export function relativeDay(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const days = Math.round((startOfDay(date) - startOfDay(now)) / DAY);
  if (days === 0) return `Today ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  if (days < -1 && days > -30) return `${-days} days late`;
  if (days > 1 && days < 7) return new Intl.DateTimeFormat('en-GB', { weekday: 'long' }).format(date);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(date);
}

export function ago(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / 1440)} d ago`;
  return fullDate(iso);
}

export const isDue = (iso: string | null) => iso !== null && Date.parse(iso) <= Date.now();

export function atNine(daysAhead: number, from = new Date()): string {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() + daysAhead, 9).toISOString();
}

export function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const digits = (value: string) => value.replace(/\D/g, '');

export function whatsappLink(lead: Lead, text = ''): string {
  const number = lead.whatsapp
    ? digits(lead.whatsapp)
    : lead.phone_type === 'landline'
      ? ''
      : digits(lead.phone_e164);
  return number && `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export const phoneLink = (lead: Lead) =>
  lead.phone ? `tel:${lead.phone_e164 || lead.phone.replace(/[^\d+]/g, '')}` : '';

export const mailLink = (lead: Lead, subject = '', body = '') =>
  lead.email &&
  `mailto:${encodeURIComponent(lead.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

export function instagramLink(value: string): string {
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value;
  return `https://www.instagram.com/${value.replace(/^@/, '').replace(/^(www\.)?instagram\.com\//, '')}`;
}
