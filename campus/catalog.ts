/* ── Dream Campus Collection '27 ──
   One row per campus. A campus is listed only once its artwork exists in
   public/campus/ (made by scripts/campus/build.mjs). To add one: draw it,
   build, add a row. Everything else (chips, counts, search) follows. */

export type CampusGroup = 'IIT' | 'BITS' | 'NIT' | 'IIIT' | 'More';
const GROUPS: CampusGroup[] = ['IIT', 'BITS', 'NIT', 'IIIT', 'More'];

export interface Campus {
  id: string;
  group: CampusGroup;
  name: string;
  /** Other things a student might type: short forms, old names, spellings. */
  aliases: string[];
  /** What the drawing shows. */
  landmark: string;
  city: string;
  state: string;
  /** Where the landmark stands across the sheet, 0–1: a phone centres on it. */
  focusX: number;
  /** Bumped when the drawing changes, so a cached copy is never kept. */
  art: number;
}

export const CAMPUSES: Campus[] = [
  { id: 'iit-bombay', group: 'IIT', name: 'IIT Bombay', aliases: ['IITB', 'Powai'], landmark: 'Main Building', city: 'Mumbai', state: 'Maharashtra', focusX: 0.56, art: 2 },
  { id: 'iit-delhi', group: 'IIT', name: 'IIT Delhi', aliases: ['IITD', 'Hauz Khas'], landmark: 'Main Building', city: 'New Delhi', state: 'Delhi', focusX: 0.655, art: 1 },
  { id: 'iit-madras', group: 'IIT', name: 'IIT Madras', aliases: ['IITM'], landmark: 'Gajendra Circle', city: 'Chennai', state: 'Tamil Nadu', focusX: 0.625, art: 1 },
  { id: 'iit-kanpur', group: 'IIT', name: 'IIT Kanpur', aliases: ['IITK', 'Kalyanpur'], landmark: 'P. K. Kelkar Library', city: 'Kanpur', state: 'Uttar Pradesh', focusX: 0.575, art: 1 },
  { id: 'iit-kharagpur', group: 'IIT', name: 'IIT Kharagpur', aliases: ['IITKGP', 'KGP'], landmark: 'Main Building', city: 'Kharagpur', state: 'West Bengal', focusX: 0.62, art: 1 },
  { id: 'iit-roorkee', group: 'IIT', name: 'IIT Roorkee', aliases: ['IITR'], landmark: 'James Thomason Building', city: 'Roorkee', state: 'Uttarakhand', focusX: 0.6625, art: 1 },
  { id: 'iit-guwahati', group: 'IIT', name: 'IIT Guwahati', aliases: ['IITG', 'Gauhati'], landmark: 'Administrative Building', city: 'Guwahati', state: 'Assam', focusX: 0.6417, art: 1 },
  { id: 'iit-hyderabad', group: 'IIT', name: 'IIT Hyderabad', aliases: ['IITH', 'Kandi'], landmark: 'Knowledge Resource Centre', city: 'Sangareddy', state: 'Telangana', focusX: 0.6125, art: 1 },
  { id: 'iit-bhu', group: 'IIT', name: 'IIT (BHU) Varanasi', aliases: ['IITBHU', 'Banaras Hindu University', 'Benares', 'Kashi'], landmark: 'Clock Tower Building', city: 'Varanasi', state: 'Uttar Pradesh', focusX: 0.65, art: 1 },
  { id: 'iit-indore', group: 'IIT', name: 'IIT Indore', aliases: ['IITI', 'Simrol'], landmark: 'Learning Resource Centre', city: 'Indore', state: 'Madhya Pradesh', focusX: 0.58, art: 1 },
  { id: 'bits-pilani', group: 'BITS', name: 'BITS Pilani', aliases: ['BITSP', 'Birla Institute'], landmark: 'Clock Tower', city: 'Pilani', state: 'Rajasthan', focusX: 0.671, art: 1 },
  { id: 'bits-goa', group: 'BITS', name: 'BITS Goa', aliases: ['BITSG', 'KK Birla Goa', 'Birla Institute'], landmark: 'The Dome', city: 'Zuarinagar', state: 'Goa', focusX: 0.654, art: 1 },
  { id: 'bits-hyderabad', group: 'BITS', name: 'BITS Hyderabad', aliases: ['BITSH', 'BPHC', 'Birla Institute', 'Shameerpet'], landmark: 'Main Block', city: 'Hyderabad', state: 'Telangana', focusX: 0.65, art: 1 },
  { id: 'nit-trichy', group: 'NIT', name: 'NIT Trichy', aliases: ['NITT', 'NIT Tiruchirappalli', 'Tiruchi'], landmark: 'Clock Tower', city: 'Tiruchirappalli', state: 'Tamil Nadu', focusX: 0.655, art: 1 },
  { id: 'nit-warangal', group: 'NIT', name: 'NIT Warangal', aliases: ['NITW', 'Hanamkonda'], landmark: 'Administrative Building', city: 'Warangal', state: 'Telangana', focusX: 0.6625, art: 1 },
];

export const campusById = (id: string | null | undefined): Campus | undefined =>
  id ? CAMPUSES.find(c => c.id === id) : undefined;

export const campusArt = (c: Campus, dark: boolean): string =>
  `/campus/${c.id}-${dark ? 'dark' : 'light'}.svg?v=${c.art}`;

/** Only the groups that have a campus, so no chip leads to an empty shelf. */
export const campusGroups = (list: Campus[] = CAMPUSES): CampusGroup[] => GROUPS.filter(g => list.some(c => c.group === g));

/* ── Search ── Name, short form, landmark, city or state. */
const plain = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g, ' ').trim();
const tight = (s: string): string => plain(s).replace(/ /g, '');

export const searchCampuses = (query: string, list: Campus[] = CAMPUSES): Campus[] => {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const joined = words.join('');
  return list
    .map((c, i) => {
      const names = [c.name, ...c.aliases].map(tight);
      if (names.includes(joined)) return { c, i, rank: 0 };
      if (joined.length > 2 && names.some(n => n.startsWith(joined))) return { c, i, rank: 1 };
      const inName = plain([c.name, ...c.aliases].join(' ')).split(/\s+/);
      const all = [...inName, ...plain([c.landmark, c.city, c.state].join(' ')).split(/\s+/)];
      if (words.every(w => inName.some(h => h.startsWith(w)))) return { c, i, rank: 2 };
      return words.every(w => all.some(h => h.startsWith(w))) ? { c, i, rank: 3 } : null;
    })
    .filter((x): x is { c: Campus; i: number; rank: number } => !!x)
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .map(x => x.c);
};

/* DEV only, kept for the tab because the app strips and rewrites its own URL:
   `?campus=<id>` puts a drawing behind the app, `?campus=open` and
   `?campus=closed` force the administrator's switch (campus/season.ts),
   `?campus=off` clears all of it. */
const devAsk = (): string | null => {
  if (!import.meta.env.DEV) return null;
  try {
    const asked = new URLSearchParams(window.location.search).get('campus');
    if (asked) sessionStorage.setItem('dev_campus', asked);
    return asked ?? sessionStorage.getItem('dev_campus');
  } catch { return null; }
};
export const devCampus = (): Campus | undefined => campusById(devAsk());
export const devSeason = (): boolean | null => {
  const ask = devAsk();
  return ask === 'open' ? true : ask === 'closed' ? false : null;
};
