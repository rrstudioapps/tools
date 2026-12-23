// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MM_PER_KM, MM_PER_MI, PRESET_MM, computeRun, distanceHundredths, formatPace, formatTime, parseDistance, parsePace, parseTime,
  riegelTime, splits, type Run,
} from './pace-calculator';

function ok(r: ReturnType<typeof computeRun>): Run {
  if (!r.ok) throw new Error('atteso ok, errore ' + r.error);
  return r.value;
}

describe('lettura e formattazione', () => {
  it('parseTime', () => {
    expect(parseTime('25:00')).toBe(1500);
    expect(parseTime('1:45:30')).toBe(6330);
    expect(parseTime('90:00')).toBe(5400);
    expect(parseTime('30:00:00')).toBe(108000);
    expect(parseTime('0:00:01')).toBe(1);
  });
  it('parseTime rifiuta formati e valori non validi', () => {
    for (const bad of ['', '25', '1:75', '1:60:00', 'a:bc', '1:2:3:4', '-1:00', '1000:00:00', '12:5x']) expect(parseTime(bad)).toBeNull();
  });
  it('parsePace', () => {
    expect(parsePace('5:30')).toBe(330);
    expect(parsePace('10:05')).toBe(605);
    expect(parsePace('5:60')).toBeNull();
    expect(parsePace('530')).toBeNull();
  });
  it('parseDistance in km e miglia', () => {
    expect(parseDistance('10', 'km')).toBe(10_000_000);
    expect(parseDistance('21,097', 'km')).toBe(21_097_000);
    expect(parseDistance('21,0975', 'km')).toBe(21_098_000); // oltre 3 decimali si arrotonda
    expect(parseDistance('1', 'mi')).toBe(MM_PER_MI);
    expect(parseDistance('13.1', 'mi')).toBe(21_082_406);
    expect(parseDistance('-3', 'km')).toBeNull();
    expect(parseDistance('abc', 'km')).toBeNull();
    expect(parseDistance('10001', 'mi')).toBeNull();
  });
  it('formatTime: oltre 24 ore e riempimenti', () => {
    expect(formatTime(108000)).toBe('30:00:00');
    expect(formatTime(3725)).toBe('1:02:05');
    expect(formatTime(59)).toBe('0:00:59');
    expect(formatPace(4500)).toBe('75:00');
    expect(formatPace(305)).toBe('5:05');
  });
  it('distanceHundredths', () => {
    expect(distanceHundredths(21_097_500, 'km')).toBe(2110);
    expect(distanceHundredths(PRESET_MM.marathon, 'mi')).toBe(2622);
  });
});

describe('computeRun', () => {
  it('distanza e tempo → ritmo e velocità: 10 km in 50:00', () => {
    const r = ok(computeRun('distance-time', 'km', 10 * MM_PER_KM, 3000));
    expect(r.paceKm).toBe(300);
    expect(r.kmh100).toBe(1200);
    expect(r.paceMi).toBe(483); // 300 s/km × 1,609344 = 482,8
    expect(r.mph100).toBe(746);
  });
  it('distanza e ritmo → tempo', () => {
    const r = ok(computeRun('distance-pace', 'km', PRESET_MM.marathon, 330));
    expect(r.timeSec).toBe(13924); // 330 × 42,195 = 13924,35 → arrotondato al secondo
  });
  it('tempo e ritmo → distanza', () => {
    const r = ok(computeRun('time-pace', 'km', 3000, 300));
    expect(r.distanceMm).toBe(10 * MM_PER_KM);
    const mi = ok(computeRun('time-pace', 'mi', 3600, 600));
    expect(mi.distanceMm).toBe(6 * MM_PER_MI);
  });
  it('tempi oltre 24 ore: 100 miglia in 30:00:00', () => {
    const r = ok(computeRun('distance-time', 'mi', 100 * MM_PER_MI, 108000));
    expect(r.timeSec).toBe(108000);
    expect(r.paceMi).toBe(1080);
    expect(formatTime(r.timeSec)).toBe('30:00:00');
  });
  it('divisioni per zero e valori nulli', () => {
    expect(computeRun('distance-time', 'km', 0, 100)).toEqual({ ok: false, error: 'distance-zero' });
    expect(computeRun('distance-time', 'km', 1000, 0)).toEqual({ ok: false, error: 'time-zero' });
    expect(computeRun('distance-pace', 'km', 1000, 0)).toEqual({ ok: false, error: 'pace-zero' });
    expect(computeRun('time-pace', 'km', 100, 0)).toEqual({ ok: false, error: 'pace-zero' });
    expect(computeRun('time-pace', 'km', 0, 300)).toEqual({ ok: false, error: 'time-zero' });
  });
  it('risultati fuori dai limiti o input non interi', () => {
    expect(computeRun('distance-pace', 'km', 10_000 * MM_PER_MI, 5999).ok).toBe(false);
    expect(computeRun('time-pace', 'km', 3_599_999, 1).ok).toBe(false);
    expect(computeRun('distance-time', 'km', NaN, 100).ok).toBe(false);
    expect(computeRun('distance-time', 'km', 1, 3_000_000).ok).toBe(false);
  });
});

describe('ritmo di partenza', () => {
  it('il ritmo digitato resta tale anche su distanze brevi, dove il tempo si arrotonda', () => {
    const r = ok(computeRun('distance-pace', 'km', 100_000, 303)); // 100 m a 5:03/km: 30,3 s
    expect(r.timeSec).toBe(30);
    expect(r.paceKm).toBe(303);
    expect(r.kmh100).toBe(1188);
    const mi = ok(computeRun('distance-pace', 'mi', 160_934, 483));
    expect(mi.paceMi).toBe(483);
  });
  it('lo stesso con tempo e ritmo', () => {
    const r = ok(computeRun('time-pace', 'mi', 7, 601));
    expect(r.paceMi).toBe(601);
  });
});

describe('splits', () => {
  it('maratona a 5:00/km: 42 km interi più il tratto finale', () => {
    const r = ok(computeRun('distance-pace', 'km', PRESET_MM.marathon, 300));
    const s = splits(r, 'km');
    expect(s.rows).toHaveLength(43);
    expect(s.rows[0]).toMatchObject({ distanceMm: MM_PER_KM, cumulative: 300, split: 300, partial: false });
    expect(s.rows[41].cumulative).toBe(12600);
    const last = s.rows[42];
    expect(last).toMatchObject({ partial: true, cumulative: r.timeSec });
    expect(last.split).toBe(r.timeSec - 12600);
    expect(s.truncated).toBe(false);
  });
  it('distanza intera: l\'ultima riga coincide con il tempo totale', () => {
    const r = ok(computeRun('distance-time', 'km', 10 * MM_PER_KM, 3001));
    const s = splits(r, 'km');
    expect(s.rows).toHaveLength(10);
    expect(s.rows[9].cumulative).toBe(3001);
    expect(s.rows.reduce((a, x) => a + x.split, 0)).toBe(3001);
  });
  it('distanza sotto un\'unità: solo la riga parziale', () => {
    const r = ok(computeRun('distance-time', 'km', 800_000, 200));
    expect(splits(r, 'km').rows).toEqual([{ distanceMm: 800_000, cumulative: 200, split: 200, partial: true }]);
  });
  it('troppe unità: tabella troncata', () => {
    const r = ok(computeRun('distance-time', 'km', 300 * MM_PER_KM, 100_000));
    const s = splits(r, 'km');
    expect(s.rows).toHaveLength(100);
    expect(s.truncated).toBe(true);
  });
  it('passaggi per miglio', () => {
    const r = ok(computeRun('distance-time', 'km', 5 * MM_PER_KM, 1500));
    const s = splits(r, 'mi');
    expect(s.rows).toHaveLength(4); // 3 miglia + tratto finale
    expect(s.rows[3].partial).toBe(true);
  });
});

describe('Riegel', () => {
  it('stessa distanza = stesso tempo', () => {
    expect(riegelTime(1500, 5 * MM_PER_KM, 5 * MM_PER_KM)).toBe(1500);
  });
  it('10 km in 50:00 → mezza maratona stimata (esponente 1,06)', () => {
    expect(riegelTime(3000, 10 * MM_PER_KM, PRESET_MM.half)).toBe(Math.round(3000 * Math.pow(2.10975, 1.06)));
    expect(riegelTime(3000, 10 * MM_PER_KM, PRESET_MM.half)).toBeGreaterThan(6300);
  });
  it('distanza più corta: tempo più breve', () => {
    expect(riegelTime(3000, 10 * MM_PER_KM, 5 * MM_PER_KM)).toBeLessThan(1500);
  });
});
