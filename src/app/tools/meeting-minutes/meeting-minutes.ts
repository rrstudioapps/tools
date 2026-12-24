// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica del verbale di riunione: durata, struttura del documento, Markdown e testo semplice.
import { formatDate } from '../invoice-generator/invoice-generator';

export const MAX_ACTIONS = 60;
export const MAX_SHORT = 200;
export const MAX_LONG = 6000;

export interface Action {
  what: string;
  who: string;
  due: string;
}

export interface Minutes {
  title: string;
  date: string;
  start: string;
  end: string;
  place: string;
  chair: string;
  secretary: string;
  /** Una persona per riga. */
  present: string;
  absent: string;
  /** Un punto per riga. */
  agenda: string;
  notes: string;
  /** Una decisione per riga. */
  decisions: string;
  actions: Action[];
  next: string;
}

export const emptyAction = (): Action => ({ what: '', who: '', due: '' });
export const emptyMinutes = (): Minutes => ({
  title: '', date: '', start: '', end: '', place: '', chair: '', secretary: '', present: '', absent: '', agenda: '', notes: '', decisions: '',
  actions: [emptyAction()], next: '',
});

export const lines = (text: string): string[] => text.split('\n').map((s) => s.trim()).filter(Boolean);

function minutesOfDay(time: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export type Duration = { kind: 'none' } | { kind: 'invalid' } | { kind: 'ok'; minutes: number };

/** Durata fra inizio e fine nello stesso giorno; una fine che precede l'inizio è un errore. */
export function duration(start: string, end: string): Duration {
  const a = minutesOfDay(start);
  const b = minutesOfDay(end);
  if (a === null || b === null) return { kind: 'none' };
  return b < a ? { kind: 'invalid' } : { kind: 'ok', minutes: b - a };
}

/** «1 h 30 min», «45 min», «2 h». */
export function formatDuration(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return [h ? `${h} h` : '', m || !h ? `${m} min` : ''].filter(Boolean).join(' ');
}

export interface MinutesLabels {
  heading: string;
  date: string;
  time: string;
  duration: string;
  place: string;
  chair: string;
  secretary: string;
  present: string;
  absent: string;
  agenda: string;
  notes: string;
  decisions: string;
  actions: string;
  what: string;
  who: string;
  due: string;
  next: string;
}

export type Section =
  | { kind: 'list' | 'numbered'; title: string; items: string[] }
  | { kind: 'text'; title: string; text: string }
  | { kind: 'actions'; title: string; rows: Action[] };

export interface MinutesDoc {
  heading: string;
  title: string;
  facts: { label: string; value: string }[];
  sections: Section[];
}

/** Il verbale senza le parti vuote: serve ad anteprima, Markdown, testo e PDF. */
export function buildDoc(m: Minutes, labels: MinutesLabels): MinutesDoc {
  const d = duration(m.start, m.end);
  const time = m.start && m.end ? `${m.start} – ${m.end}` : m.start || m.end;
  const facts = [
    { label: labels.date, value: formatDate(m.date) },
    { label: labels.time, value: time },
    { label: labels.duration, value: d.kind === 'ok' ? formatDuration(d.minutes) : '' },
    { label: labels.place, value: m.place.trim() },
    { label: labels.chair, value: m.chair.trim() },
    { label: labels.secretary, value: m.secretary.trim() },
  ].filter((f) => f.value !== '');
  const sections: Section[] = [
    { kind: 'list', title: labels.present, items: lines(m.present) },
    { kind: 'list', title: labels.absent, items: lines(m.absent) },
    { kind: 'numbered', title: labels.agenda, items: lines(m.agenda) },
    { kind: 'text', title: labels.notes, text: m.notes.trim() },
    { kind: 'list', title: labels.decisions, items: lines(m.decisions) },
    {
      kind: 'actions',
      title: labels.actions,
      rows: m.actions
        .map((a) => ({ what: a.what.trim(), who: a.who.trim(), due: formatDate(a.due) }))
        .filter((a) => a.what || a.who || a.due),
    },
    { kind: 'text', title: labels.next, text: m.next.trim() },
  ];
  return {
    heading: labels.heading,
    title: m.title.trim(),
    facts,
    sections: sections.filter((s) => (s.kind === 'text' ? s.text !== '' : s.kind === 'actions' ? s.rows.length > 0 : s.items.length > 0)),
  };
}

export const isEmptyDoc = (d: MinutesDoc): boolean => d.title === '' && d.facts.length === 0 && d.sections.length === 0;

/** Il testo scritto dall'utente non deve diventare formattazione o HTML nel Markdown. */
export function escapeMarkdown(s: string): string {
  return s
    .replace(/[\\`*_[\]<>|~&]/g, '\\$&')
    .replace(/^(\s*)([#+=-])/, '$1\\$2')
    .replace(/^(\s*\d+)([.)])(?=\s|$)/, '$1\\$2');
}

export function toMarkdown(doc: MinutesDoc, labels: MinutesLabels): string {
  const md = escapeMarkdown;
  const out = [`# ${md(doc.title ? `${doc.heading}: ${doc.title}` : doc.heading)}`];
  if (doc.facts.length) out.push(doc.facts.map((f) => `- **${f.label}:** ${md(f.value)}`).join('\n'));
  for (const s of doc.sections) {
    out.push(`## ${s.title}`);
    if (s.kind === 'text') out.push(s.text.split('\n').map((l) => md(l.trimEnd())).join('  \n').replace(/\n {2}\n/g, '\n\n'));
    else if (s.kind === 'actions') {
      out.push(
        [
          `| ${labels.what} | ${labels.who} | ${labels.due} |`,
          '| --- | --- | --- |',
          ...s.rows.map((r) => `| ${md(r.what)} | ${md(r.who)} | ${md(r.due)} |`),
        ].join('\n'),
      );
    } else out.push(s.items.map((item, i) => `${s.kind === 'numbered' ? `${i + 1}.` : '-'} ${md(item)}`).join('\n'));
  }
  return out.join('\n\n') + '\n';
}

export function toPlainText(doc: MinutesDoc, labels: MinutesLabels): string {
  const out = [doc.title ? `${doc.heading.toUpperCase()}: ${doc.title}` : doc.heading.toUpperCase()];
  if (doc.facts.length) out.push(doc.facts.map((f) => `${f.label}: ${f.value}`).join('\n'));
  for (const s of doc.sections) {
    let body: string;
    if (s.kind === 'text') body = s.text;
    else if (s.kind === 'actions') {
      body = s.rows
        .map((r, i) => [`${i + 1}. ${r.what}`, r.who && `${labels.who}: ${r.who}`, r.due && `${labels.due}: ${r.due}`].filter(Boolean).join(' — '))
        .join('\n');
    } else body = s.items.map((item, i) => `${s.kind === 'numbered' ? `${i + 1}.` : '-'} ${item}`).join('\n');
    out.push(`${s.title.toUpperCase()}\n${body}`);
  }
  return out.join('\n\n') + '\n';
}
