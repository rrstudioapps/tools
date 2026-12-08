// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import {
  MAX_ZONES, WATCH_ZERO, addZone, buildLaps, dayOffset, diffMinutes, elapsedMs, formatClock, formatDiff, formatStopwatch, formatZoneDate, isDaytime, lapsToCsv,
  pauseWatch, removeZone, startWatch,
} from './stopwatch-world-clock';

describe('cronometro', () => {
  it('il tempo è una differenza: dopo una pausa lunga non si perde nulla', () => {
    const run = startWatch(WATCH_ZERO, 1000);
    // la scheda resta in background: nessun tick, ma il tempo è giusto
    expect(elapsedMs(run, 61_000)).toBe(60_000);
    const stopped = pauseWatch(run, 61_000);
    expect(stopped).toEqual({ accumulated: 60_000, startedAt: null });
    // da fermo non avanza
    expect(elapsedMs(stopped, 999_999)).toBe(60_000);
    // alla ripresa si somma
    const again = startWatch(stopped, 100_000);
    expect(elapsedMs(again, 102_500)).toBe(62_500);
  });
  it('avvio e pausa ripetuti non cambiano lo stato', () => {
    const run = startWatch(WATCH_ZERO, 10);
    expect(startWatch(run, 500)).toBe(run);
    expect(pauseWatch(WATCH_ZERO, 5)).toBe(WATCH_ZERO);
  });
  it('un orologio che torna indietro non dà tempi negativi', () => {
    expect(elapsedMs({ accumulated: 100, startedAt: 500 }, 400)).toBe(100);
  });
  it('formatta al centesimo, troncando', () => {
    expect(formatStopwatch(0)).toBe('00:00.00');
    expect(formatStopwatch(9)).toBe('00:00.00');
    expect(formatStopwatch(10)).toBe('00:00.01');
    expect(formatStopwatch(1239)).toBe('00:01.23');
    expect(formatStopwatch(59_999)).toBe('00:59.99');
    expect(formatStopwatch(60_000)).toBe('01:00.00');
    expect(formatStopwatch(3_599_990)).toBe('59:59.99');
    expect(formatStopwatch(3_600_000)).toBe('1:00:00.00');
    expect(formatStopwatch(36_000_000 + 61_230)).toBe('10:01:01.23');
    expect(formatStopwatch(-50)).toBe('00:00.00');
  });
});

describe('giri', () => {
  it('calcola gli intervalli dai tempi totali', () => {
    const laps = buildLaps([1000, 2500, 6000]);
    expect(laps.map((l) => l.lapMs)).toEqual([1000, 1500, 3500]);
    expect(laps.map((l) => l.totalMs)).toEqual([1000, 2500, 6000]);
    expect(laps.map((l) => l.n)).toEqual([1, 2, 3]);
  });
  it('segna migliore e peggiore solo con almeno due giri diversi', () => {
    const laps = buildLaps([1000, 2500, 6000]);
    expect(laps.find((l) => l.best)?.n).toBe(1);
    expect(laps.find((l) => l.worst)?.n).toBe(3);
    expect(buildLaps([1000]).some((l) => l.best || l.worst)).toBe(false);
    expect(buildLaps([1000, 3000]).filter((l) => l.best || l.worst)).toHaveLength(2);
    expect(buildLaps([1000, 2000, 3000]).some((l) => l.best || l.worst)).toBe(false);
    expect(buildLaps([])).toEqual([]);
  });
  it('esporta in CSV con intestazione e millisecondi esatti', () => {
    const csv = lapsToCsv(buildLaps([1230, 4000]), ['Lap', 'Interval', 'Total', 'Interval ms', 'Total ms']);
    expect(csv).toBe('Lap,Interval,Total,Interval ms,Total ms\n1,00:01.23,00:01.23,1230,1230\n2,00:02.77,00:04.00,2770,4000\n');
  });
  it('mette tra virgolette le intestazioni con virgole', () => {
    expect(lapsToCsv([], ['a,b', 'c', 'd', 'e', 'f'])).toBe('"a,b",c,d,e,f\n');
  });
});

describe('orologio mondiale (date fisse)', () => {
  // 15 marzo 2026, 12:00 UTC: gli USA sono già all'ora legale (dall'8 marzo), l'Italia non ancora (dal 29 marzo)
  const MAR = Date.UTC(2026, 2, 15, 12, 0, 0);
  const JUL = Date.UTC(2026, 6, 1, 12, 0, 0);

  it('mostra l\'ora del fuso', () => {
    expect(formatClock(MAR, 'UTC')).toBe('12:00:00');
    expect(formatClock(MAR, 'Europe/Rome')).toBe('13:00:00');
    expect(formatClock(MAR, 'America/New_York')).toBe('08:00:00');
    expect(formatClock(MAR, 'Asia/Kolkata')).toBe('17:30:00');
    expect(formatClock(Date.UTC(2026, 2, 15, 23, 59, 59), 'UTC')).toBe('23:59:59');
    expect(formatClock(Date.UTC(2026, 2, 15, 0, 0, 0), 'UTC')).toBe('00:00:00');
  });
  it('la differenza tiene conto dell\'ora legale, anche sfasata tra i due fusi', () => {
    expect(diffMinutes('America/New_York', 'Europe/Rome', MAR)).toBe(-300); // 5 ore, non 6
    expect(diffMinutes('America/New_York', 'Europe/Rome', JUL)).toBe(-360);
    expect(diffMinutes('Asia/Kolkata', 'UTC', MAR)).toBe(330);
    expect(diffMinutes('Asia/Tokyo', 'Asia/Tokyo', MAR)).toBe(0);
    expect(diffMinutes('Australia/Sydney', 'Europe/Rome', JUL)).toBe(8 * 60);
  });
  it('formatta la differenza', () => {
    expect(formatDiff(330)).toBe('+5:30');
    expect(formatDiff(-300)).toBe('-5:00');
    expect(formatDiff(-30)).toBe('-0:30');
    expect(formatDiff(0)).toBe('+0:00');
  });
  it('indica ieri, oggi o domani rispetto al riferimento', () => {
    const t = Date.UTC(2026, 2, 15, 20, 0, 0);
    expect(dayOffset(t, 'Asia/Tokyo', 'UTC')).toBe(1); // 05:00 del 16
    expect(dayOffset(t, 'Europe/Rome', 'UTC')).toBe(0);
    expect(dayOffset(t, 'Pacific/Honolulu', 'Asia/Tokyo')).toBe(-1);
    // a cavallo di fine mese e di anno
    expect(dayOffset(Date.UTC(2026, 11, 31, 20, 0, 0), 'Asia/Tokyo', 'UTC')).toBe(1);
  });
  it('giorno e notte dall\'ora locale del fuso', () => {
    expect(isDaytime(MAR, 'Europe/Rome')).toBe(true); // 13:00
    expect(isDaytime(MAR, 'America/New_York')).toBe(true); // 08:00
    expect(isDaytime(MAR, 'Pacific/Honolulu')).toBe(false); // 02:00
    expect(isDaytime(Date.UTC(2026, 2, 15, 5, 59, 0), 'UTC')).toBe(false);
    expect(isDaytime(Date.UTC(2026, 2, 15, 6, 0, 0), 'UTC')).toBe(true);
    expect(isDaytime(Date.UTC(2026, 2, 15, 19, 59, 0), 'UTC')).toBe(true);
    expect(isDaytime(Date.UTC(2026, 2, 15, 20, 0, 0), 'UTC')).toBe(false);
  });
  it('la data ha giorno e mese nella lingua', () => {
    expect(formatZoneDate(MAR, 'Asia/Tokyo', 'en-GB')).toMatch(/Sun.*15.*Mar/);
    expect(formatZoneDate(Date.UTC(2026, 2, 15, 20, 0, 0), 'Asia/Tokyo', 'en-GB')).toMatch(/Mon.*16.*Mar/);
  });
});

describe('elenco dei fusi', () => {
  it('non aggiunge doppioni e rispetta il limite', () => {
    expect(addZone(['UTC'], 'UTC')).toEqual(['UTC']);
    expect(addZone(['UTC'], 'Asia/Tokyo')).toEqual(['UTC', 'Asia/Tokyo']);
    const full = Array.from({ length: MAX_ZONES }, (_, i) => 'Etc/GMT+' + (i + 1));
    expect(addZone(full, 'UTC')).toEqual(full);
  });
  it('rimuove un fuso', () => {
    expect(removeZone(['UTC', 'Asia/Tokyo'], 'UTC')).toEqual(['Asia/Tokyo']);
  });
});
