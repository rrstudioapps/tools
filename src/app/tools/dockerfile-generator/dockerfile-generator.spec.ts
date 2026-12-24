// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  EXAMPLE_VERSIONS, LANGS, PACKAGE_MANAGERS, commandArgs, defaults, dockerfile, dockerignore, exec, requiredFiles, tag, validate,
  warnings, type Lang, type Options,
} from './dockerfile-generator';

const make = (lang: Lang, patch: Partial<Options> = {}): Options => ({
  ...defaults(lang),
  version: EXAMPLE_VERSIONS[lang][0],
  version2: EXAMPLE_VERSIONS[lang][1],
  ...patch,
});

function variants(): Options[] {
  const out: Options[] = [];
  for (const lang of LANGS) {
    for (const pm of PACKAGE_MANAGERS[lang].length ? PACKAGE_MANAGERS[lang] : ['']) {
      const latest = { version: 'latest', version2: 'latest', healthcheck: false };
      for (const extra of lang === 'dotnet' ? [{}] : [{}, latest]) out.push(make(lang, { pm, ...extra }));
    }
  }
  out.push(make('node', { buildCommand: 'npm run build' }));
  out.push(make('static', { staticBuild: false, dir: 'dist' }), make('static', { staticBuild: false, dir: '.' }), make('static', { staticBuild: false, dir: 'build/web' }));
  return out;
}

/** Quanto basta della sintassi del .dockerignore per i modelli generati: `*` in un segmento, `**\/` a ogni livello. */
function ignored(path: string, patterns: string[]): boolean {
  const regex = (p: string): RegExp =>
    new RegExp('^' + p.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*\*\//g, '\u0001').replace(/\*/g, '[^/]*').replaceAll('\u0001', '(?:.*/)?') + '(?:/.*)?$');
  return patterns.some((p) => regex(p).test(path));
}

describe('dockerfile-generator: coerenza fra Dockerfile e .dockerignore', () => {
  it('nessuna variante copia dal progetto un file escluso', () => {
    for (const o of variants()) {
      const file = dockerfile(o);
      expect(file, JSON.stringify(validate(o))).not.toBeNull();
      const patterns = dockerignore(o).trim().split('\n');
      const sources = file!.split('\n')
        .filter((l) => l.startsWith('COPY ') && !l.startsWith('COPY --from') && !l.startsWith('COPY <<'))
        .flatMap((l) => l.split(' ').slice(1, -1))
        // un jolly finale su un file facoltativo conta per il nome che può trovare
        .map((s) => s.replace(/\/$/, '').replace(/^\*\.csproj$/, 'App.csproj').replace(/\*$/, ''));
      for (const s of sources) if (s !== '.') expect(ignored(s, patterns), `${o.lang}/${o.pm}: ${s}`).toBe(false);
      for (const f of requiredFiles(o)) expect(ignored(f.split(' ')[0].replace('*', 'App'), patterns), f).toBe(false);
    }
  });
  it('il controllo di prova riconosce le esclusioni', () => {
    expect(ignored('dist', ['dist'])).toBe(true);
    expect(ignored('a/node_modules/x', ['**/node_modules'])).toBe(true);
    expect(ignored('.env.local', ['**/.env.*'])).toBe(true);
    expect(ignored('package.json', ['**/.env', '*.log'])).toBe(false);
  });
  it('esclude dist solo quando si compila nell\'immagine; vendor solo con Composer', () => {
    expect(dockerignore(make('node'))).not.toMatch(/^dist$/m);
    expect(dockerignore(make('node', { buildCommand: 'npm run build' }))).toMatch(/^dist$/m);
    expect(dockerignore(make('static', { staticBuild: false }))).not.toMatch(/^dist$/m);
    expect(dockerignore(make('php', { pm: 'none' }))).not.toContain('vendor');
  });
});

describe('dockerfile-generator: contenuto', () => {
  it('ogni variante ha più stadi o una base pronta, utente non root, porta e CMD in forma exec', () => {
    for (const o of variants()) {
      const file = dockerfile(o)!;
      expect(file.startsWith('# syntax=docker/dockerfile:1\n')).toBe(true);
      expect(file).toMatch(/^USER (node|app|www-data|101|\$APP_UID)$/m);
      expect(file).toMatch(/^EXPOSE \d+$/m);
      const cmd = /^CMD (\[.*\])$/m.exec(file)![1];
      expect(JSON.parse(cmd)).toEqual(commandArgs(o.command).args);
      expect(file.includes('HEALTHCHECK')).toBe(o.healthcheck);
      expect(file).not.toMatch(/latest-/);
    }
  });
  it('copia prima il file di blocco, poi il resto', () => {
    const file = dockerfile(make('node', { pm: 'pnpm' }))!;
    expect(file.indexOf('COPY package.json pnpm-lock.yaml')).toBeLessThan(file.indexOf('COPY . .'));
    expect(file).toContain('RUN pnpm install --frozen-lockfile');
  });
  it('CMD: virgolette, barre e caratteri di controllo escapati in JSON', () => {
    const file = dockerfile(make('node', { command: `node -e "console.log(\\"a\\\\b\\")" 'x y'` }))!;
    expect(file).toContain('CMD ["node", "-e", "console.log(\\"a\\\\b\\")", "x y"]');
    expect(exec(['a\nb'])).toBe('["a\\nb"]');
  });
  it('tag e latest', () => {
    expect(tag('22', 'alpine')).toBe('22-alpine');
    expect(tag('latest', 'slim')).toBe('slim');
    expect(tag('Latest', '')).toBe('latest');
    expect(warnings(make('node', { version: 'latest' }))).toEqual(['latest']);
    expect(warnings(make('node', { port: '80', command: 'node $X' }))).toEqual(['lowPort', 'variable']);
  });
  it('sito statico: SPA e heredoc senza espansione', () => {
    const file = dockerfile(make('static', { spa: true }))!;
    expect(file).toContain('COPY <<"EOF" /etc/nginx/conf.d/default.conf');
    expect(file).toContain('try_files $uri $uri/ /index.html;');
    expect(file).toContain('COPY --from=build /app/dist/ /usr/share/nginx/html/');
  });
});

describe('dockerfile-generator: valori non validi', () => {
  const codes = (lang: Lang, patch: Partial<Options>): string[] => validate(make(lang, patch)).map((e) => `${e.field}:${e.code}`);
  it('versione obbligatoria, tag ben formato e senza suffisso', () => {
    expect(codes('node', { version: '' })).toEqual(['version:required']);
    expect(codes('node', { version: '22\nRUN id' })).toEqual(['version:tag']);
    expect(codes('node', { version: '22-alpine' })).toEqual(['version:suffix']);
    expect(codes('go', { version2: '' })).toEqual(['version2:required']);
    expect(codes('dotnet', { version: 'latest' })).toEqual(['version:number']);
    expect(dockerfile(make('node', { version: '' }))).toBeNull();
  });
  it('porta, percorso e comando', () => {
    expect(codes('node', { port: '0' })).toEqual(['port:port']);
    expect(codes('node', { port: '65536' })).toEqual(['port:port']);
    expect(codes('node', { healthPath: "/'); process.exit(0)" })).toEqual(['healthPath:path']);
    expect(codes('node', { command: 'a && b' })).toEqual(['command:operator']);
    expect(codes('node', { command: 'a "b' })).toEqual(['command:quotes']);
    expect(codes('node', { command: '  ' })).toEqual(['command:required']);
  });
  it('compilazione su una riga e cartelle che restano nel contesto', () => {
    expect(codes('node', { buildCommand: 'a \\' })).toEqual(['buildCommand:line']);
    expect(codes('node', { buildCommand: 'cat <<X' })).toEqual(['buildCommand:line']);
    expect(codes('static', { buildCommand: '' })).toEqual(['buildCommand:required']);
    for (const dir of ['../x', '/etc', 'node_modules', '.git', 'a/.env', 'x.log', 'a b', '$HOME']) {
      expect(codes('static', { staticBuild: false, dir }), dir).toEqual(['dir:dir']);
    }
    expect(codes('static', { dir: '.' })).toEqual(['dir:dir']);
    expect(codes('php', { publicDir: "a'; id" })).toEqual(['publicDir:dir']);
    expect(codes('go', { goPackage: './cmd/x && id' })).toEqual(['goPackage:package']);
    expect(codes('go', { goPackage: './cmd/server' })).toEqual([]);
  });
});
