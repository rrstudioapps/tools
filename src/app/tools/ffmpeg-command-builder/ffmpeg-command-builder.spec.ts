// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  DEFAULT_CONFIG, EVEN_FILTER, asFile, atempoChain, buildCommand, concatLine, defaultOutput, escapeFilterValue, parseTime, quotePosix, quoteWindows, type FfmpegConfig,
} from './ffmpeg-command-builder';

const build = (patch: Partial<FfmpegConfig> = {}) => buildCommand({ ...DEFAULT_CONFIG, ...patch });
const codes = (patch: Partial<FfmpegConfig>) => build(patch).issues.map((i) => i.code);

describe('ffmpeg: protezione degli argomenti', () => {
  it('POSIX: apici singoli, apostrofo compreso', () => {
    expect(quotePosix('video.mp4')).toBe('video.mp4');
    expect(quotePosix("l'estate.mp4")).toBe(`'l'\\''estate.mp4'`);
    expect(quotePosix('a;rm -rf $HOME.mp4')).toBe("'a;rm -rf $HOME.mp4'");
    expect(quotePosix('')).toBe("''");
  });
  it('Windows: doppi apici e barre rovesciate', () => {
    expect(quoteWindows('C:\\video\\a.mp4')).toBe('C:\\video\\a.mp4');
    expect(quoteWindows('a & b.mp4')).toBe('"a & b.mp4"');
    expect(quoteWindows('C:\\mie cose\\')).toBe('"C:\\mie cose\\\\"');
    expect(quoteWindows('a"b')).toBe('"a\\"b"');
  });
  it('nomi che sembrano opzioni o protocolli', () => {
    expect(asFile('-x.mp4')).toBe('./-x.mp4');
    expect(asFile('ep:1.mp4')).toBe('./ep:1.mp4');
    expect(asFile('C:\\a.mp4')).toBe('C:\\a.mp4');
    expect(asFile('dir/a:b.mp4')).toBe('dir/a:b.mp4');
  });
  it('filtro dei sottotitoli: due livelli, come nella documentazione dei filtri', () => {
    // esempio della documentazione ffmpeg («Notes on filtergraph escaping»)
    expect(escapeFilterValue("this is a 'string': may contain one, or more, special characters\\")).toBe(
      "this is a \\\\\\'string\\\\\\'\\\\: may contain one\\, or more\\, special characters\\\\\\\\",
    );
  });
  it('righe del file elenco', () => {
    expect(concatLine("l'ora.mp4")).toBe("file 'l'\\''ora.mp4'");
  });
});

describe('ffmpeg: tempi e velocità', () => {
  it('legge i formati dei tempi', () => {
    expect(parseTime('90')).toBe(90);
    expect(parseTime('1:30')).toBe(90);
    expect(parseTime('00:01:30.5')).toBe(90.5);
    for (const bad of ['', '1:75', 'abc', '-3', '1:2:3:4']) expect(parseTime(bad)).toBeNull();
  });
  it('atempo in catena fuori da 0,5-2', () => {
    expect(atempoChain(1.5)).toEqual([1.5]);
    expect(atempoChain(5)).toEqual([2, 2, 1.25]);
    expect(atempoChain(0.2)).toEqual([0.5, 0.5, 0.8]);
    expect(atempoChain(0.5)).toEqual([0.5]);
  });
});

describe('ffmpeg: ricette', () => {
  it('converte in mp4 e propone il nome', () => {
    expect(build().posix).toBe("ffmpeg -i input.mov -c:v libx264 -pix_fmt yuv420p -vf 'scale=trunc(iw/2)*2:trunc(ih/2)*2' -c:a aac -movflags +faststart input.mp4");
    expect(build({ input: 'a.mp4' }).output).toBe('a-converted.mp4');
    expect(build({ overwrite: true, remux: true }).posix).toBe('ffmpeg -y -i input.mov -c copy -movflags +faststart input.mp4');
    expect(codes({ format: 'webm', remux: true })).toContain('webmCopy');
    expect(codes({ output: 'x.mkv' })).toContain('extMismatch');
  });
  it('comprime con CRF predefinito o scelto', () => {
    expect(build({ recipe: 'compress' }).posix).toBe("ffmpeg -i input.mov -c:v libx264 -vf 'scale=trunc(iw/2)*2:trunc(ih/2)*2' -crf 23 -c:a copy input-compressed.mp4");
    expect(build({ recipe: 'compress', codec: 'h265', crf: '30', preset: 'slow' }).posix).toContain('-crf 30 -preset slow -tag:v hvc1');
    expect(build({ recipe: 'compress', codec: 'vp9', copyAudio: false }).posix).toContain('-b:v 0 -c:a libopus');
    expect(codes({ recipe: 'compress', crf: '52' })).toContain('range');
    expect(codes({ recipe: 'compress', codec: 'vp9', crf: '52' })).not.toContain('range');
  });
  it('taglia con -ss prima o dopo -i', () => {
    expect(build({ recipe: 'cut' }).posix).toBe("ffmpeg -ss 00:00:10 -to 00:00:20 -i input.mov -vf 'scale=trunc(iw/2)*2:trunc(ih/2)*2' input-cut.mov");
    expect(build({ recipe: 'cut', seek: 'output', copy: true, endMode: 'duration', end: '5' }).posix).toBe(
      'ffmpeg -i input.mov -ss 00:00:10 -t 5 -c copy input-cut.mov',
    );
    expect(codes({ recipe: 'cut', end: '5' })).toContain('endBefore');
    expect(codes({ recipe: 'cut', start: '', end: '' })).toContain('noCut');
    expect(codes({ recipe: 'cut', start: 'x' })).toContain('time');
  });
  it('ridimensiona con misure pari', () => {
    expect(build({ recipe: 'scale' }).posix).toContain('-vf scale=1280:-2');
    expect(build({ recipe: 'scale', width: '', height: '721' }).posix).toContain('-vf scale=-2:720');
    expect(codes({ recipe: 'scale', height: '721' })).toContain('odd');
    expect(build({ recipe: 'scale', height: '720' }).posix).toContain('force_original_aspect_ratio=decrease:force_divisible_by=2');
    expect(codes({ recipe: 'scale', width: '' })).toContain('noSize');
    expect(build({ recipe: 'scale', width: '0' }).posix).toBe('');
  });
  it('estrae l’audio', () => {
    expect(build({ recipe: 'audio' }).posix).toBe('ffmpeg -i input.mov -vn -c:a libmp3lame -q:a 2 input.mp3');
    expect(build({ recipe: 'audio', audioFormat: 'copy' }).output).toBe('input.mka');
  });
  it('crea GIF con la tavolozza', () => {
    expect(build({ recipe: 'gif' }).posix).toBe(
      "ffmpeg -ss 00:00:10 -to 00:00:20 -i input.mov -filter_complex 'fps=12,scale=480:-1:flags=lanczos,split[a][b];[a]palettegen[p];[b][p]paletteuse' -loop 0 input.gif",
    );
  });
  it('unisce con elenco o con filtro', () => {
    const r = build({ recipe: 'concat', files: "a.mp4\n\n b'.mp4 " });
    expect(r.posix).toBe('ffmpeg -f concat -safe 0 -i list.txt -c copy joined.mp4');
    expect(r.list).toBe("file 'a.mp4'\nfile 'b'\\''.mp4'\n");
    expect(build({ recipe: 'concat', concatMode: 'encode' }).posix).toBe(
      "ffmpeg -i part1.mp4 -i part2.mp4 -filter_complex '[0:v:0][0:a:0][1:v:0][1:a:0]concat=n=2:v=1:a=1[c][a];[c]scale=trunc(iw/2)*2:trunc(ih/2)*2[v]' -map '[v]' -map '[a]' joined.mp4",
    );
    expect(codes({ recipe: 'concat', files: 'a.mp4' })).toContain('fewFiles');
    expect(codes({ recipe: 'concat', output: 'part1.mp4' })).toContain('same');
  });
  it('aggiunge sottotitoli', () => {
    expect(build({ recipe: 'subs', input: 'a.mp4' }).posix).toBe(
      "ffmpeg -i a.mp4 -i subtitles.srt -map 0:v -map '0:a?' -map 1:0 -c copy -c:s mov_text -metadata:s:s:0 language=ita a-subtitled.mp4",
    );
    expect(build({ recipe: 'subs', input: 'a.mkv' }).posix).toContain('-c:s srt');
    expect(build({ recipe: 'subs', subMode: 'burn', subFile: 's.srt' }).posix).toContain("-vf 'scale=trunc(iw/2)*2:trunc(ih/2)*2,subtitles=s.srt'");
    expect(codes({ recipe: 'subs', language: 'it' })).toContain('language');
  });
  it('cambia velocità e toglie l’audio', () => {
    expect(build({ recipe: 'speed', factor: '4' }).posix).toBe("ffmpeg -i input.mov -vf 'setpts=PTS/4,scale=trunc(iw/2)*2:trunc(ih/2)*2' -af atempo=2,atempo=2 input-speed.mov");
    expect(build({ recipe: 'speed', factor: '0,5', hasAudio: false }).posix).toContain("-vf 'setpts=PTS/0.5,scale=trunc(iw/2)*2:trunc(ih/2)*2' -an");
    expect(codes({ recipe: 'speed', factor: '40' })).toContain('factor');
    expect(build({ recipe: 'mute' }).posix).toBe('ffmpeg -i input.mov -c:v copy -an input-muted.mov');
  });
  it('estrae fotogrammi', () => {
    expect(build({ recipe: 'frames' }).posix).toBe('ffmpeg -i input.mov -vf fps=1/10 input-%04d.png');
    expect(build({ recipe: 'frames', frameMode: 'single', imageFormat: 'jpg' }).posix).toBe(
      'ffmpeg -ss 00:00:10 -i input.mov -frames:v 1 -update 1 -q:v 2 input-frame.jpg',
    );
    expect(codes({ recipe: 'frames', output: 'x.png' })).toContain('pattern');
    expect(codes({ recipe: 'frames', interval: '0' })).toContain('interval');
    expect(defaultOutput({ ...DEFAULT_CONFIG, recipe: 'frames', input: '50%.mp4' })).toBe('50%%-%04d.png');
  });
  it('arrotonda a dimensioni pari solo quando ricodifica in H.264 o H.265', () => {
    expect(build({ recipe: 'compress', codec: 'h265' }).posix).toContain(EVEN_FILTER);
    expect(build({ recipe: 'cut' }).notes.map((n) => n.key)).toContain('even');
    for (const patch of [
      { remux: true }, { format: 'webm' }, { recipe: 'compress', codec: 'vp9' }, { recipe: 'compress', codec: 'av1' },
      { recipe: 'cut', copy: true }, { recipe: 'subs' }, { recipe: 'mute' }, { recipe: 'concat' }, { recipe: 'speed', input: 'a.webm' },
    ] as Partial<FfmpegConfig>[]) {
      expect(build(patch).posix, JSON.stringify(patch)).not.toContain(EVEN_FILTER);
    }
  });
  it('non mostra comandi con errori', () => {
    const r = build({ input: '  ' });
    expect(r.posix).toBe('');
    expect(r.windows).toBe('');
    expect(codes({ input: 'a.mp4', output: 'a.mp4' })).toContain('same');
    expect(codes({ input: 'a\u0001.mp4' })).toContain('name');
  });
  it('versione per Windows', () => {
    expect(build({ input: 'il mio.mov' }).windows).toContain('-i "il mio.mov"');
    expect(build({ input: 'a"b.mov' }).windows).toBe('');
    expect(codes({ recipe: 'frames' })).toContain('winPercent');
  });
});
