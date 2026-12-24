// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { unzlibSync, zlibSync } from 'fflate';
import { DEFAULT_SETTINGS, PLATFORMS, contentsJson, crc32, encodePng, iconSpecs, manifestJson, packageFiles, place, textFiles, type IconSettings } from './app-icon-generator';

const settings: IconSettings = { ...DEFAULT_SETTINGS, margin: 0, background: '#102030' };

describe('elenco dei file', () => {
  it('iOS: ogni voce di Contents.json ha il suo file della misura giusta, senza alfa', () => {
    const specs = iconSpecs('ios');
    const images = (JSON.parse(contentsJson()) as { images: { size: string; scale: string; filename: string }[] }).images;
    expect(images).toHaveLength(18);
    expect(specs).toHaveLength(13);
    for (const i of images) {
      const spec = specs.find((s) => s.path.endsWith('/' + i.filename))!;
      expect(spec.width).toBe(parseFloat(i.size) * parseInt(i.scale, 10));
      expect(spec.opaque).toBe(true);
    }
  });
  it('Android: densità con le misure ufficiali (48 dp e 108 dp)', () => {
    const size = (p: string) => iconSpecs('android').find((s) => s.path === p)!.width;
    expect([size('android/res/mipmap-mdpi/ic_launcher.png'), size('android/res/mipmap-hdpi/ic_launcher.png'), size('android/res/mipmap-xxxhdpi/ic_launcher.png')]).toEqual([48, 72, 192]);
    expect([size('android/res/mipmap-mdpi/ic_launcher_foreground.png'), size('android/res/mipmap-xxxhdpi/ic_launcher_foreground.png')]).toEqual([108, 432]);
    expect(textFiles('android', settings)['android/res/values/ic_launcher_background.xml']).toContain('>#102030<');
  });
  it('percorsi tutti diversi', () => {
    const paths = PLATFORMS.flatMap((p) => iconSpecs(p).map((s) => s.path));
    expect(new Set(paths).size).toBe(paths.length);
  });
  it('manifest con icone any e maskable, nome di riserva', () => {
    const m = JSON.parse(manifestJson({ ...settings, name: '  ' }));
    expect(m.name).toBe('My app');
    expect(m.icons.map((i: { purpose: string }) => i.purpose)).toEqual(['any', 'any', 'maskable', 'maskable']);
    for (const icon of m.icons) expect(iconSpecs('pwa').some((s) => s.path === 'pwa/' + icon.src)).toBe(true);
  });
  it('pacchetto: app.ico al posto delle immagini intermedie, errore se manca un PNG', () => {
    const pngs = new Map(PLATFORMS.flatMap((p) => iconSpecs(p)).map((s) => [s.path, new Uint8Array([1])] as const));
    const files = packageFiles(PLATFORMS, pngs, settings);
    expect(Object.keys(files).some((p) => p.startsWith('windows/ico/'))).toBe(false);
    expect([...files['windows/app.ico'].subarray(0, 6)]).toEqual([0, 0, 1, 0, 7, 0]);
    expect(files['ios/AppIcon.appiconset/Contents.json']).toBeDefined();
    expect(Object.keys(packageFiles(['pwa'], pngs, settings)).every((p) => p.startsWith('pwa/'))).toBe(true);
    expect(() => packageFiles(['ios'], new Map(), settings)).toThrow();
  });
});

describe('composizione', () => {
  const spec = (kind: 'plain' | 'foreground' | 'maskable' | 'round', opaque = false) => ({ width: 108, height: 108, kind, opaque });
  it('contieni: immagine intera e centrata', () => {
    expect(place(spec('plain'), 200, 100, settings)).toMatchObject({ sx: 0, sw: 200, sh: 100, dx: 0, dy: 27, dw: 108, dh: 54 });
  });
  it('riempi: taglia al centro', () => {
    expect(place(spec('plain'), 200, 100, { ...settings, fit: 'cover' })).toMatchObject({ sx: 50, sy: 0, sw: 100, sh: 100, dw: 108, dh: 108 });
  });
  it('area sicura di adattiva (66 su 108) e maskable (80%)', () => {
    expect(place(spec('foreground'), 10, 10, settings)).toMatchObject({ dx: 21, dy: 21, dw: 66, dh: 66, background: null });
    expect(place(spec('maskable', true), 10, 10, settings).dw).toBeCloseTo(86.4, 5);
  });
  it('riempi su adattiva e maskable arriva al bordo, anche con un margine', () => {
    for (const kind of ['foreground', 'maskable'] as const) expect(place(spec(kind), 10, 10, { ...settings, fit: 'cover', margin: 20 }).dw).toBe(108);
  });
  it('margine e sfondo', () => {
    expect(place(spec('plain'), 10, 10, { ...settings, margin: 25 })).toMatchObject({ dx: 27, dw: 54 });
    expect(place(spec('plain'), 10, 10, { ...settings, transparent: true }).background).toBeNull();
    expect(place(spec('plain', true), 10, 10, { ...settings, transparent: true }).background).toBe('#102030');
    expect(place(spec('round'), 10, 10, settings).clip).toBe('circle');
    expect(place(spec('plain'), 10, 10, { ...settings, margin: 999 }).dw).toBeCloseTo(108 * 0.2, 5);
  });
});

describe('PNG senza alfa', () => {
  it('CRC32 dal valore di controllo standard', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('firma, IHDR in RGB e pixel ricostruibili', () => {
    const rgba = new Uint8Array([10, 20, 30, 255, 5, 250, 30, 255]);
    const png = encodePng(rgba, 2, 1, zlibSync);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(png.buffer);
    expect([view.getUint32(16), view.getUint32(20), png[24], png[25]]).toEqual([2, 1, 8, 2]);
    const idat = png.subarray(41, 41 + view.getUint32(33));
    // filtro Sub: il secondo pixel è la differenza dal primo, modulo 256
    expect([...unzlibSync(idat)]).toEqual([1, 10, 20, 30, 251, 230, 0]);
    expect([...png.subarray(-12)]).toEqual([0, 0, 0, 0, 73, 69, 78, 68, 0xae, 0x42, 0x60, 0x82]);
  });

  it('con alfa: tipo di colore 6 e quattro canali per pixel', () => {
    const png = encodePng(new Uint8Array([10, 20, 30, 0, 5, 250, 30, 255]), 2, 1, zlibSync, true);
    const view = new DataView(png.buffer);
    expect([png[24], png[25]]).toEqual([8, 6]);
    expect([...unzlibSync(png.subarray(41, 41 + view.getUint32(33)))]).toEqual([1, 10, 20, 30, 0, 251, 230, 0, 255]);
  });
});
