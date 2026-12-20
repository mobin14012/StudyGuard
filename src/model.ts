export type Theme = 'dark' | 'light' | 'system';
export type Browser = 'chrome' | 'edge';

export interface Settings {
  goalMinutes: number;
  idleSeconds: number;
  passive: boolean;
  chromeMode: 'sites' | 'all';
  edgeMode: 'sites' | 'all';
  theme: Theme;
  tray: boolean;
  startup: boolean;
  notifications: boolean;
}

export interface AppRule { id: number; name: string; path: string; package: string; enabled: number }
export interface WebsiteRule { id: number; domain: string; path: string; subdomains: number; enabled: number }
export interface Day { day: string; ms: number }
export interface Resource { label: string; kind: string; ms: number }
export interface ResourceTotal extends Resource { key: string }
export interface RecentResource extends ResourceTotal { last: number; reference: string }
export interface Session { id: number; started: number; ended: number | null; interrupted: number; ms: number }
export interface Interval extends Resource { id: number; start: number; end: number }
export interface AnalyticsReport { days: Day[]; resources: ResourceTotal[] }
export interface Snapshot {
  state: string;
  total: number;
  session: number | null;
  paused: boolean;
  reason?: string;
  resource?: string;
  monitorConnected?: boolean;
  monitorError?: string;
  recovery?: string;
  dataDirectory?: string;
  apps: AppRule[];
  websites: WebsiteRule[];
  settings: Settings;
  connections: Record<Browser, boolean>;
  ids: Record<Browser, string>;
  report: {
    today: number; yesterday: number; week: number; month: number; average: number; streak: number;
    daily: Day[]; resources: Resource[]; sessions: Session[]; recent?: RecentResource[];
    calendar?: Day[]; longestStreak?: number;
  };
}

export interface Command {
  (action: string, payload?: unknown): Promise<boolean>;
}

declare global {
  interface Window {
    studyguard: {
      call<T = Snapshot>(action: string, payload?: unknown): Promise<T>;
      subscribe(callback: (data: Snapshot) => void): () => void;
      onOpenSettings(callback: () => void): () => void;
    };
  }
}

export const desktop = window.studyguard;

export const empty: Snapshot = {
  state: 'Starting desktop', total: 0, session: null, paused: false, apps: [], websites: [],
  settings: {
    goalMinutes: 120, idleSeconds: 180, passive: false, chromeMode: 'sites', edgeMode: 'sites',
    theme: 'dark', tray: true, startup: false, notifications: true,
  },
  connections: { chrome: false, edge: false }, ids: { chrome: '', edge: '' },
  report: { today: 0, yesterday: 0, week: 0, month: 0, average: 0, streak: 0, daily: [], resources: [], sessions: [] },
};

export function clock(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

export function duration(ms: number) {
  if (ms === 0) return '0 min';
  if (ms < 1000) return '<1 sec';
  if (ms < 60000) return `${Math.floor(ms / 1000)} sec`;
  const minutes = Math.floor(ms / 60000);
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${String(minutes % 60).padStart(2, '0')}m` : `${minutes} min`;
}

export function sessionState(data: Snapshot) {
  if (data.state === 'Counting') return { label: 'Counting', tone: 'success', description: data.resource || 'Approved activity' };
  if (data.paused && data.session) return { label: 'Paused', tone: 'neutral', description: 'Resume when you’re ready. Your time is saved.' };
  if (data.state === 'Waiting — Idle') return { label: 'Idle', tone: 'warning', description: 'Counting resumes when approved activity returns.' };
  if (data.session) return { label: 'Waiting', tone: 'warning', description: data.reason || 'Open an approved resource to start counting.' };
  if (data.state === 'Session Finished') return { label: 'Finished', tone: 'info', description: 'This session is saved in your history.' };
  if (data.state === 'Starting desktop') return { label: 'Connecting', tone: 'neutral', description: 'Connecting to the Windows monitor.' };
  return { label: 'Ready', tone: 'neutral', description: 'Time counts while an approved resource is in the foreground.' };
}

export function dayDate(day: string) {
  return new Date(`${day}T12:00:00`);
}

export function dateKey(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(value => String(value).padStart(2, '0')).join('-');
}
