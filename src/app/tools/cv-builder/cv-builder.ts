// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica del curriculum: dati, limiti, salvataggio in JSON, ordine delle sezioni e struttura del documento.

export const TEMPLATES = ['classic', 'modern', 'compact'] as const;
export type Template = (typeof TEMPLATES)[number];
export const SECTIONS = ['profile', 'experience', 'education', 'languages', 'skills'] as const;
export type SectionKey = (typeof SECTIONS)[number];

export const MAX_ENTRIES = 30;
export const MAX_LANGUAGES = 20;
export const MAX_SHORT = 200;
export const MAX_LONG = 4000;
/** Foto già ridotta (data URL): abbondante per un lato di 600 px. */
export const MAX_PHOTO_CHARS = 1_500_000;
export const MAX_JSON_CHARS = 3_000_000;

export const PERSONAL_FIELDS = ['name', 'headline', 'email', 'phone', 'city', 'website'] as const;
export type PersonalKey = (typeof PERSONAL_FIELDS)[number];
export type Personal = Record<PersonalKey, string>;

/** Esperienza o titolo di studio: `title` è il ruolo o il titolo, `org` l'azienda o la scuola. */
export interface Entry {
  title: string;
  org: string;
  place: string;
  from: string;
  to: string;
  current: boolean;
  text: string;
}

export interface Language {
  name: string;
  level: string;
}

export interface CvData {
  personal: Personal;
  profile: string;
  experience: Entry[];
  education: Entry[];
  languages: Language[];
  /** Una competenza (o un gruppo) per riga. */
  skills: string;
  /** Nota in fondo (per esempio il consenso al trattamento dei dati). */
  footnote: string;
  /** Foto facoltativa come data URL JPEG o PNG; vuota se manca. */
  photo: string;
  order: SectionKey[];
  template: Template;
}

export const emptyEntry = (): Entry => ({ title: '', org: '', place: '', from: '', to: '', current: false, text: '' });
export const emptyLanguage = (): Language => ({ name: '', level: '' });
export const emptyCv = (): CvData => ({
  personal: { name: '', headline: '', email: '', phone: '', city: '', website: '' },
  profile: '',
  experience: [emptyEntry()],
  education: [emptyEntry()],
  languages: [emptyLanguage()],
  skills: '',
  footnote: '',
  photo: '',
  order: [...SECTIONS],
  template: 'classic',
});

const PHOTO = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Ordine valido: solo sezioni note, senza doppioni; quelle mancanti finiscono in coda. */
export function normalizeOrder(raw: readonly unknown[]): SectionKey[] {
  const out: SectionKey[] = [];
  for (const k of raw) if ((SECTIONS as readonly unknown[]).includes(k) && !out.includes(k as SectionKey)) out.push(k as SectionKey);
  return [...out, ...SECTIONS.filter((k) => !out.includes(k))];
}

/** Sposta di un posto l'elemento `index` (delta -1 o +1); fuori dai bordi non cambia nulla. */
export function move<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const out = [...list];
  const to = index + delta;
  if (index < 0 || index >= out.length || to < 0 || to >= out.length) return out;
  [out[index], out[to]] = [out[to], out[index]];
  return out;
}

export function toJson(data: CvData): string {
  return JSON.stringify({ app: 'rrstudio-cv', version: 1, data }, null, 2);
}

export type JsonError = 'tooBig' | 'syntax' | 'format' | 'limits';
export type JsonResult = { ok: true; data: CvData } | { ok: false; error: JsonError };

class Invalid extends Error {
  constructor(readonly code: JsonError) {
    super(code);
  }
}

function obj(v: unknown): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Invalid('format');
  return v as Record<string, unknown>;
}
/** Testo mancante = vuoto; di altro tipo o troppo lungo si rifiuta (mai tagliato in silenzio). */
function str(v: unknown, max: number): string {
  if (v === undefined) return '';
  if (typeof v !== 'string') throw new Invalid('format');
  if (v.length > max) throw new Invalid('limits');
  return v;
}
function list(v: unknown, max: number): Record<string, unknown>[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new Invalid('format');
  if (v.length > max) throw new Invalid('limits');
  return v.map(obj);
}
const entry = (e: Record<string, unknown>): Entry => ({
  title: str(e['title'], MAX_SHORT),
  org: str(e['org'], MAX_SHORT),
  place: str(e['place'], MAX_SHORT),
  from: str(e['from'], MAX_SHORT),
  to: str(e['to'], MAX_SHORT),
  current: e['current'] === true,
  text: str(e['text'], MAX_LONG),
});

/** Riapre un file salvato con `toJson`. */
export function fromJson(text: string): JsonResult {
  if (text.length > MAX_JSON_CHARS) return { ok: false, error: 'tooBig' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'syntax' };
  }
  try {
    const root = obj(raw);
    if (root['app'] !== 'rrstudio-cv' || root['version'] !== 1) throw new Invalid('format');
    const d = obj(root['data']);
    const p = obj(d['personal']);
    const photo = str(d['photo'], MAX_PHOTO_CHARS);
    if (photo !== '' && !PHOTO.test(photo)) throw new Invalid('format');
    const data = emptyCv();
    for (const k of PERSONAL_FIELDS) data.personal[k] = str(p[k], MAX_SHORT);
    data.profile = str(d['profile'], MAX_LONG);
    data.experience = list(d['experience'], MAX_ENTRIES).map(entry);
    data.education = list(d['education'], MAX_ENTRIES).map(entry);
    data.languages = list(d['languages'], MAX_LANGUAGES).map((l) => ({ name: str(l['name'], MAX_SHORT), level: str(l['level'], MAX_SHORT) }));
    data.skills = str(d['skills'], MAX_LONG);
    data.footnote = str(d['footnote'], MAX_LONG);
    data.photo = photo;
    data.order = normalizeOrder(Array.isArray(d['order']) ? d['order'] : []);
    data.template = TEMPLATES.find((t) => t === d['template']) ?? 'classic';
    return { ok: true, data };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.code };
    throw e;
  }
}

/** «mar 2021 – oggi»; una sola data resta da sola. */
export function period(e: Entry, present: string): string {
  const from = e.from.trim();
  const to = e.current ? present : e.to.trim();
  return from && to ? `${from} – ${to}` : from || to;
}

export interface CvLabels {
  sections: Record<SectionKey, string>;
  present: string;
}

export interface OutlineItem {
  head: string;
  sub: string;
  meta: string;
  text: string;
}
export interface OutlineSection {
  key: SectionKey;
  title: string;
  items: OutlineItem[];
}

const item = (part: Partial<OutlineItem>): OutlineItem => ({ head: '', sub: '', meta: '', text: '', ...part });

/** Il contenuto del curriculum nell'ordine scelto, senza sezioni né voci vuote: serve all'anteprima e al PDF. */
export function outline(data: CvData, labels: CvLabels): OutlineSection[] {
  const entries = (list: readonly Entry[]) =>
    list
      .filter((e) => [e.title, e.org, e.place, e.from, e.to, e.text].some((v) => v.trim() !== ''))
      .map((e) =>
        item({
          head: e.title.trim(),
          sub: [e.org.trim(), e.place.trim()].filter(Boolean).join(', '),
          meta: period(e, labels.present),
          text: e.text.trim(),
        }),
      );
  const build: Record<SectionKey, () => OutlineItem[]> = {
    profile: () => (data.profile.trim() ? [item({ text: data.profile.trim() })] : []),
    experience: () => entries(data.experience),
    education: () => entries(data.education),
    languages: () =>
      data.languages
        .filter((l) => l.name.trim() !== '')
        .map((l) => item({ text: [l.name.trim(), l.level.trim()].filter(Boolean).join(' — ') })),
    skills: () =>
      data.skills
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => item({ text: `• ${s}` })),
  };
  return data.order.map((key) => ({ key, title: labels.sections[key], items: build[key]() })).filter((s) => s.items.length > 0);
}

/** Tutti i testi che finiscono nel PDF (per l'avviso sui caratteri non scrivibili). */
export function cvTexts(data: CvData): string[] {
  return [
    ...PERSONAL_FIELDS.map((k) => data.personal[k]),
    data.profile,
    data.skills,
    data.footnote,
    ...[...data.experience, ...data.education].flatMap((e) => [e.title, e.org, e.place, e.from, e.to, e.text]),
    ...data.languages.flatMap((l) => [l.name, l.level]),
  ];
}
