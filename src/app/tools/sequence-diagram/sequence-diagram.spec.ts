// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { SQD_DICTIONARIES } from './sequence-diagram.i18n';
import { LIMITS, SequenceError, draw, parse } from './sequence-diagram';

const error = (text: string) => {
  try {
    parse(text);
  } catch (e) {
    if (e instanceof SequenceError) return [e.code, e.line];
    throw e;
  }
  return null;
};

const FULL = `title Accesso
actor U as Utente
participant S as Server web
U->+S: Accedi
S->>S: controlla la password
note over U,S: canale cifrato
note left of U: inizio
note right of S: fine
alt corretta
  S-->U: ok
else sbagliata
  loop 3 volte
    S-->U: riprova
  end
end
opt ricordami
  S->>U: cookie
end
deactivate S`;

describe('sequence-diagram: lettura', () => {
  it('partecipanti, alias, frecce e attivazioni', () => {
    const d = parse(FULL);
    expect(d.title).toBe('Accesso');
    expect(d.participants).toEqual([
      { id: 'U', label: 'Utente', actor: true },
      { id: 'S', label: 'Server web', actor: false },
    ]);
    expect(d.events[0]).toEqual({ kind: 'message', from: 0, to: 1, arrow: 'sync', text: 'Accedi', activate: true, deactivate: false });
    expect(d.events[1]).toMatchObject({ from: 1, to: 1, arrow: 'async' });
    expect(d.events.filter((e) => e.kind === 'message').map((e) => e.arrow)).toEqual(['sync', 'async', 'reply', 'reply', 'async']);
  });

  it('nomi con spazi, testo con i due punti, a capo, commenti e parole chiave come nomi', () => {
    const d = parse('# commento\n// altro\nLoop -> Base dati : SELECT a: b\\nfine\nNote-->Loop');
    expect(d.participants.map((p) => p.id)).toEqual(['Loop', 'Base dati', 'Note']);
    expect(d.events[0]).toMatchObject({ text: 'SELECT a: b\nfine' });
    expect(d.events[1]).toMatchObject({ text: '' });
  });

  it('errori con il numero di riga', () => {
    expect(error('A->B: x\nboh')).toEqual(['syntax', 2]);
    expect(error('A->: x')).toEqual(['name', 1]);
    expect(error('else')).toEqual(['else', 1]);
    expect(error('opt x\nelse y\nend')).toEqual(['else', 2]);
    expect(error('end')).toEqual(['end', 1]);
    expect(error('loop x\nA->B\nalt y\nend')).toEqual(['open', 1]);
    expect(error('A-->-B: x')).toEqual(['inactive', 1]);
    expect(error('deactivate A')).toEqual(['inactive', 1]);
    expect(error('actor A\nparticipant A')).toEqual(['duplicate', 2]);
    expect(error('note over A,B,C: x')).toEqual(['note', 1]);
    expect(error('note left of A,B: x')).toEqual(['note', 1]);
    expect(error('note over A:  ')).toEqual(['noLabel', 1]);
    expect(error('participant A as ')).toEqual(['noLabel', 1]);
    expect(parse('title Da A -> B').title).toBe('Da A -> B');
    expect(error('alt\n'.repeat(LIMITS.depth + 1))).toEqual(['depth', LIMITS.depth + 1]);
    expect(error('A->B\n'.repeat(LIMITS.events + 1))).toEqual(['events', LIMITS.events + 1]);
    expect(error(Array.from({ length: LIMITS.participants + 1 }, (_, i) => `actor p${i}`).join('\n'))).toEqual(['many', LIMITS.participants + 1]);
    expect(error('x'.repeat(LIMITS.text + 1))).toEqual(['long', 1]);
  });
});

describe('sequence-diagram: disegno', () => {
  const rects = (svg: string) => [...svg.matchAll(/<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((m) => m.slice(1).map(Number));

  it('tutto sta dentro il disegno', () => {
    const { svg, width, height } = draw(parse(FULL));
    const [left] = /viewBox="(-?\d+)/.exec(svg)!.slice(1).map(Number);
    for (const [x, y, w, h] of rects(svg)) {
      expect(x).toBeGreaterThanOrEqual(left);
      expect(x + w).toBeLessThanOrEqual(left + width);
      expect(y + h).toBeLessThanOrEqual(height);
    }
    expect(svg).not.toContain('NaN');
    expect(svg).not.toContain('Infinity');
  });

  it('un messaggio lungo allontana i partecipanti e le intestazioni non si toccano', () => {
    const heads = (text: string) => rects(draw(parse(text)).svg).filter((r) => r[3] === 28);
    const short = heads('A->B: x');
    const long = heads('A->B: ' + 'parola '.repeat(5));
    expect(long[2][0] - long[0][0]).toBeGreaterThan(short[2][0] - short[0][0]);
    expect(short[0][0] + short[0][2]).toBeLessThan(short[2][0]);
  });

  it('escape dei testi, riquadro vuoto e attivazione non chiusa', () => {
    const { svg } = draw(parse('title <b>\nactivate A\nA->B: <script>&\nloop\nend'));
    expect(svg).not.toContain('<script>');
    expect(svg).not.toContain('<b>');
    expect(svg).toContain('fill="#d5dde8"');
    expect(draw(parse('opt vuoto\nend')).svg).not.toContain('NaN');
  });
});

it('sequence-diagram: gli esempi delle due lingue si leggono', () => {
  for (const lang of ['it', 'en'] as const) {
    const d = parse(SQD_DICTIONARIES[lang]['sqd.example']);
    expect([d.participants.length, d.events.filter((e) => e.kind === 'message').length]).toEqual([3, 8]);
  }
});
