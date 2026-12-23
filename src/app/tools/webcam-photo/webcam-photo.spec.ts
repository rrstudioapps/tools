// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { MAX_SIDE, buildConstraints, classifyError, deviceName, fitSize, nextCount, onStreamEnded, openStream, photoName, qualityValue, zipTree } from './webcam-photo';

describe('classifyError', () => {
  it('riconosce i casi principali', () => {
    expect(classifyError({ name: 'NotAllowedError' })).toBe('denied');
    expect(classifyError(new DOMException('x', 'SecurityError'))).toBe('denied');
    expect(classifyError({ name: 'NotFoundError' })).toBe('notFound');
    expect(classifyError({ name: 'OverconstrainedError' })).toBe('notFound');
    expect(classifyError({ name: 'NotReadableError' })).toBe('busy');
    expect(classifyError({ name: 'AbortError' })).toBe('busy');
  });
  it('il resto è «other», anche con valori strani', () => {
    expect(classifyError(new TypeError('x'))).toBe('other');
    expect(classifyError(null)).toBe('other');
    expect(classifyError('boom')).toBe('other');
    expect(classifyError(undefined)).toBe('other');
  });
});

describe('buildConstraints', () => {
  it('senza fotocamera scelta non fissa il dispositivo', () => {
    const c = buildConstraints('');
    expect(c.audio).toBe(false);
    expect(c.video.deviceId).toBeUndefined();
    expect(c.video.width.ideal).toBe(1920);
  });
  it('con fotocamera scelta usa exact', () => {
    expect(buildConstraints('abc').video.deviceId).toEqual({ exact: 'abc' });
  });
});

describe('fitSize', () => {
  it('lascia le dimensioni normali', () => {
    expect(fitSize(1280, 720)).toEqual({ w: 1280, h: 720 });
  });
  it('riduce mantenendo le proporzioni', () => {
    expect(fitSize(8192, 4096)).toEqual({ w: MAX_SIDE, h: 2048 });
    expect(fitSize(3000, 6000, 3000)).toEqual({ w: 1500, h: 3000 });
  });
  it('video non pronto', () => {
    expect(fitSize(0, 0)).toBeNull();
    expect(fitSize(NaN, 100)).toBeNull();
  });
});

describe('nomi, qualità, conto', () => {
  it('nome della fotocamera', () => {
    expect(deviceName(' HD Cam ', 0, 'Camera')).toBe('HD Cam');
    expect(deviceName('', 1, 'Camera')).toBe('Camera 2');
  });
  it('nome del file', () => {
    expect(photoName(7, 'jpg')).toBe('webcam-007.jpg');
    expect(photoName(123, 'png')).toBe('webcam-123.png');
  });
  it('qualità limitata', () => {
    expect(qualityValue(90)).toBe(0.9);
    expect(qualityValue(500)).toBe(1);
    expect(qualityValue(-3)).toBe(0.1);
    expect(qualityValue(NaN)).toBe(0.92);
  });
  it('conto alla rovescia non scende sotto zero', () => {
    expect(nextCount(3)).toBe(2);
    expect(nextCount(0)).toBe(0);
  });
});

describe('zipTree', () => {
  it('rende unici i nomi uguali e il file si legge', () => {
    const tree = zipTree([
      { name: 'a.png', data: strToU8('uno') },
      { name: 'a.png', data: strToU8('due') },
      { name: 'b', data: strToU8('tre') },
      { name: 'b', data: strToU8('quattro') },
    ]);
    expect(Object.keys(tree)).toEqual(['a.png', 'a-2.png', 'b', 'b-2']);
    const files = unzipSync(zipSync(tree));
    expect(strFromU8(files['a-2.png'])).toBe('due');
    expect(strFromU8(files['b-2'])).toBe('quattro');
  });
});

describe('openStream', () => {
  const fake = () => {
    const s = { stopped: false, getTracks: () => [{ stop: () => void (s.stopped = true) }] };
    return s;
  };

  it('pagina lasciata durante la richiesta di permesso: la camera si spegne', async () => {
    let alive = true;
    const s = fake();
    const out = await openStream(async () => ((alive = false), s), () => '', () => undefined, () => alive);
    expect(out).toBeNull();
    expect(s.stopped).toBe(true);
  });

  it('pagina lasciata e richiesta fallita: non si richiede di nuovo', async () => {
    let alive = true;
    let calls = 0;
    const out = await openStream(
      async (): Promise<ReturnType<typeof fake>> => {
        calls++;
        alive = false;
        throw { name: 'NotFoundError' };
      },
      () => 'x',
      () => undefined,
      () => alive,
    );
    expect(out).toBeNull();
    expect(calls).toBe(1);
  });

  it('fotocamera cambiata mentre si apriva: si chiude la prima e si apre quella scelta', async () => {
    let id = 'a';
    const streams = [fake(), fake()];
    const asked: (string | undefined)[] = [];
    const out = await openStream(
      async (c) => {
        asked.push(c.video.deviceId?.exact);
        id = 'b';
        return streams[asked.length - 1];
      },
      () => id,
      () => (id = ''),
      () => true,
    );
    expect(asked).toEqual(['a', 'b']);
    expect(streams[0].stopped).toBe(true);
    expect(out).toBe(streams[1]);
  });

  it('fotocamera scollegata: passa alla predefinita, poi l’errore esce', async () => {
    let id = 'a';
    let calls = 0;
    const get = async (): Promise<ReturnType<typeof fake>> => {
      calls++;
      throw { name: 'OverconstrainedError' };
    };
    await expect(openStream(get, () => id, () => (id = ''), () => true)).rejects.toEqual({ name: 'OverconstrainedError' });
    expect(calls).toBe(2);
    expect(id).toBe('');
  });
});

describe('onStreamEnded', () => {
  it('segnala il video interrotto, una volta sola', () => {
    const track = new EventTarget();
    let n = 0;
    onStreamEnded({ getVideoTracks: () => [track] }, () => n++);
    track.dispatchEvent(new Event('ended'));
    track.dispatchEvent(new Event('ended'));
    expect(n).toBe(1);
  });
});
