// Every lever x–minimal has. Stored in chrome.storage.local and mirrored into
// x.com's localStorage so the first paint at document_start already knows them.

export type Settings = {
  /** Schema version, for one-time migrations of stored settings. */
  v: number;
  enabled: boolean;
  /** auto follows the system's light/dark mode. */
  ground: 'auto' | 'paper' | 'ink';
  /** Auto uses the theme's reading face. */
  face: 'auto' | 'sans' | 'mono' | 'x';
  /** Reading size in px, as a sans would set it; mono is matched to look the same size. */
  readSize: '12' | '13' | '14' | '15' | '16' | '17';
  /** Reading column width: narrow (580px), standard (640px), or wide (720px). */
  width: 'narrow' | 'standard' | 'wide';
  /** Handles, times, counts, tabs, actions: one face with the text, or mono. */
  system: 'sans' | 'mono';
  /** Engagement numbers in the feed. A post's own page always shows them in full. */
  counts: 'off' | 'hover' | 'on';
  avatars: 'color' | 'mono' | 'off';
  /** Profile banners: X's 3:1, a calmer 4:1 crop, or none. */
  banner: 'full' | 'slim' | 'off';
  density: 'airy' | 'compact';
  /** Verified checks: the text color, X's blue, or none. Gold and gray checks keep their own color. */
  badges: 'ink' | 'blue' | 'hide';
  /** Lowercase interface labels and all-caps post text, or keep the original casing. */
  case: 'lower' | 'x';
  /** The Grok button on posts (and beside a translation). */
  grok: 'show' | 'hide';
  /** X Chat threads: stacked (avatar, name and time once per run, messages under it on one edge) or bubbles on two sides. */
  chat: 'stacked' | 'bubbles';
  /** Links with no picture worth showing: a small outlined card, or two lines behind a hairline. */
  links: 'card' | 'line';
  /** Posts someone paid to boost: hidden like ads, or shown with a small gray label. */
  boosted: 'hide' | 'show';
  /** Show Lists in the rail. */
  railLists: boolean;
  /** A plain "highlights" tab on profiles (the posts tab's menu is gone). */
  highlights: boolean;
  /** Which home timeline to hold: For you, Following, or whatever X picks. */
  home: 'for you' | 'following' | 'free';
  /** The tab bar on home (for you · following · lists). */
  homeTabs: 'show' | 'hide';
  /** "keep": the save button also likes (and un-keeping removes both). Off by default:
   * a like is public and a bookmark is private, so joining them is a choice. */
  keep: boolean;
  /** View counts: on the opened post's date line, or nowhere. */
  views: 'post' | 'off';
  /** A small ✦ on posts in the top ~5% of what you've scrolled past, by saves-weighted velocity. */
  signal: boolean;
  /** Click X's own "Show translation" on posts as they come up. */
  translate: boolean;
  /** Set aside "@grok is this true" replies. */
  asideGrok: boolean;
  /** Set aside replies that are only emoji. */
  asideEmoji: boolean;
  /** A line in Following where you left off last time. */
  marker: boolean;
  /** Quietly folded keywords, #hashtags, or @handles (stored locally only). */
  muted: string[];
};

export const DEFAULTS: Settings = {
  v: 12,
  enabled: true,
  ground: 'ink',
  face: 'auto',
  readSize: '14',
  width: 'standard',
  system: 'sans',
  counts: 'on',
  avatars: 'color',
  banner: 'off',
  density: 'airy',
  badges: 'ink',
  case: 'lower',
  grok: 'show',
  links: 'card',
  boosted: 'hide',
  chat: 'stacked',
  railLists: false,
  highlights: false,
  home: 'for you',
  homeTabs: 'hide',
  keep: false,
  views: 'post',
  signal: true,
  translate: true,
  asideGrok: true,
  asideEmoji: true,
  marker: true,
  muted: [],
};

export const KEY = 'rx:settings';

export function normalizeMuteTerm(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 80);
}

export function sanitizeMuted(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const term = normalizeMuteTerm(item);
    if (!term || seen.has(term)) continue;
    seen.add(term);
    out.push(term);
    if (out.length >= 100) break;
  }
  return out;
}

export function sanitize(raw: unknown): Settings {
  const s = { ...DEFAULTS, muted: [] as string[], v: 0 };
  if (raw && typeof raw === 'object') {
    for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) {
      if (k === 'muted') continue;
      const v = (raw as Record<string, unknown>)[k];
      if (typeof v === typeof DEFAULTS[k]) (s as Record<string, unknown>)[k] = v;
    }
    s.muted = sanitizeMuted((raw as Record<string, unknown>).muted);
  }
  // Migrations are for settings stored by an older version. A fresh install
  // (nothing stored, so no version number) simply gets today's defaults.
  const stored = !!raw && typeof (raw as Record<string, unknown>).v === 'number';
  if (stored) {
    // v2: counts show by default (they were hover-only).
    if (s.v < 2) s.counts = 'on';
    // v4: details in sans by default.
    if (s.v < 4) s.system = 'sans';
    // (v5 once turned keep on. It now stays off unless you choose it: a like is public, a save is not.)
    // v6: profile banners off.
    if (s.v < 6) s.banner = 'off';
    // v7: home held on For you, tab bar hidden.
    if (s.v < 7) {
      s.home = 'for you';
      s.homeTabs = 'hide';
    }
    // v9: badges are ink, blue or hidden (was show / hide).
    if (s.v < 9 || !['ink', 'blue', 'hide'].includes(s.badges)) s.badges = s.badges === 'hide' ? 'hide' : 'ink';
    // v11: the old default now follows the theme.
    if (s.v < 11 && s.face === 'sans') s.face = 'auto';
  }
  if (s.chat !== 'bubbles') s.chat = 'stacked';
  if (s.links !== 'line') s.links = 'card';
  // Avatars were stored as 'color' before 1.0; any value outside the list is color.
  if (!['color', 'mono', 'off'].includes(s.avatars)) s.avatars = 'color';
  // v10: post text is 14px by default (was 15).
  if (stored && s.v < 10 && s.readSize === '15') s.readSize = '14';
  // Every choice is one the palette offers, whatever the source: a copy of the settings also lives in x.com's own
  // page storage (for the first frame), where any script on the page could write.
  for (const [k, list] of Object.entries(CHOICES) as [keyof typeof CHOICES, readonly string[]][]) {
    if (!list.includes(s[k] as string)) (s as Record<string, unknown>)[k] = DEFAULTS[k];
  }
  s.v = DEFAULTS.v;
  return s;
}

/** The choices the palette offers for each enumerable setting, in order. */
export const CHOICES = {
  face: ['auto', 'sans', 'mono', 'x'],
  readSize: ['12', '13', '14', '15', '16', '17'],
  width: ['narrow', 'standard', 'wide'],
  system: ['sans', 'mono'],
  counts: ['off', 'hover', 'on'],
  avatars: ['color', 'mono', 'off'],
  banner: ['full', 'slim', 'off'],
  views: ['post', 'off'],
  home: ['for you', 'following', 'free'],
  homeTabs: ['show', 'hide'],
  density: ['airy', 'compact'],
  ground: ['ink', 'paper', 'auto'],
  badges: ['ink', 'blue', 'hide'],
  case: ['lower', 'x'],
  grok: ['show', 'hide'],
  links: ['card', 'line'],
  boosted: ['hide', 'show'],
  chat: ['stacked', 'bubbles'],
} as const;
