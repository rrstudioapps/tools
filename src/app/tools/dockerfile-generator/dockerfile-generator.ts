// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { tokenize } from '../../shared/shell-tokenize';

/**
 * Generatore di Dockerfile e .dockerignore: logica pura. Ogni valore scritto dall'utente è controllato prima di entrare
 * nel file (tag, percorsi) oppure codificato in JSON (CMD in forma exec). Nessuna versione è scelta dallo strumento.
 */

export const LANGS = ['node', 'python', 'go', 'java', 'php', 'dotnet', 'static'] as const;
export type Lang = (typeof LANGS)[number];

export const PACKAGE_MANAGERS: Record<Lang, readonly string[]> = {
  node: ['npm', 'pnpm', 'yarn'],
  python: ['pip', 'poetry', 'uv'],
  go: [],
  java: ['maven', 'gradle'],
  php: ['composer', 'none'],
  dotnet: [],
  static: ['npm', 'pnpm', 'yarn'],
};

export const MAX_COMMAND = 500;

export interface Options {
  lang: Lang;
  pm: string;
  /** Versione dell'immagine principale (per il sito statico: nginx). */
  version: string;
  /** Seconda versione: Alpine (Go), Composer (PHP), Node (sito statico con compilazione). */
  version2: string;
  port: string;
  healthcheck: boolean;
  healthPath: string;
  /** Comando di avvio, come in un terminale (diventa CMD in forma exec). */
  command: string;
  /** Comando di compilazione (Node e sito statico); vuoto = nessuno. */
  buildCommand: string;
  /** Sito statico: compilare prima con Node. */
  staticBuild: boolean;
  /** Sito statico: cartella da pubblicare. */
  dir: string;
  /** Sito statico: le pagine mancanti rispondono con index.html. */
  spa: boolean;
  /** PHP: cartella pubblica dentro il progetto (vuota = la radice). */
  publicDir: string;
  /** Go: pacchetto da compilare. */
  goPackage: string;
}

export const EXAMPLE_VERSIONS: Record<Lang, [string, string]> = {
  node: ['22', ''],
  python: ['3.13', ''],
  go: ['1.25', '3.22'],
  java: ['21', ''],
  php: ['8.4', '2.8'],
  dotnet: ['9.0', ''],
  static: ['1.29', '22'],
};

const PORTS: Record<Lang, string> = { node: '3000', python: '8000', go: '8080', java: '8080', php: '8080', dotnet: '8080', static: '8080' };
const COMMANDS: Record<Lang, string> = {
  node: 'node server.js',
  python: 'python main.py',
  go: '/app/app',
  java: 'java -jar /app/app.jar',
  php: 'apache2-foreground',
  dotnet: 'dotnet MyApp.dll',
  static: 'nginx -g "daemon off;"',
};

export function defaults(lang: Lang): Options {
  return {
    lang,
    pm: PACKAGE_MANAGERS[lang][0] ?? '',
    version: '',
    version2: '',
    port: PORTS[lang],
    healthcheck: true,
    healthPath: '/',
    command: COMMANDS[lang],
    buildCommand: lang === 'static' ? 'npm run build' : '',
    staticBuild: lang === 'static',
    dir: 'dist',
    spa: false,
    publicDir: '',
    goPackage: '.',
  };
}

export const needsVersion2 = (o: Options): boolean =>
  o.lang === 'go' || (o.lang === 'php' && o.pm === 'composer') || (o.lang === 'static' && o.staticBuild);

export const usesBuildCommand = (o: Options): boolean => o.lang === 'node' || (o.lang === 'static' && o.staticBuild);

export type Field = 'version' | 'version2' | 'port' | 'healthPath' | 'command' | 'buildCommand' | 'dir' | 'publicDir' | 'goPackage';
export type ErrorCode = 'required' | 'tag' | 'suffix' | 'port' | 'path' | 'quotes' | 'operator' | 'line' | 'dir' | 'package' | 'number';
export interface FieldError {
  field: Field;
  code: ErrorCode;
}
export type Warning = 'latest' | 'lowPort' | 'variable';

const TAG = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/;

function tagError(v: string): ErrorCode | null {
  if (!v) return 'required';
  if (!TAG.test(v)) return 'tag';
  // il suffisso lo aggiunge il generatore: «22-alpine» diventerebbe «22-alpine-alpine»
  return /alpine|slim|apache|jre|jdk|bookworm|trixie|bullseye/i.test(v) ? 'suffix' : null;
}

/** Cartella relativa dentro il progetto, che il .dockerignore generato non esclude. */
function isSafeDir(dir: string): boolean {
  if (dir === '.') return true;
  return dir.split('/').every((s) => /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(s) && s !== 'node_modules' && s !== 'Dockerfile' && !s.endsWith('.log'));
}

const trimDir = (dir: string): string => dir.trim().replace(/^\.\//, '').replace(/\/+$/, '');

export function commandArgs(line: string): { args: string[]; error: ErrorCode | null } {
  const t = tokenize(line.trim());
  if (line.length > MAX_COMMAND) return { args: [], error: 'line' };
  if (t.unterminated) return { args: [], error: 'quotes' };
  // in forma exec non c'è shell: pipe, «&&» e reindirizzamenti non funzionerebbero
  if (t.stoppedAt) return { args: [], error: 'operator' };
  return t.tokens.length ? { args: t.tokens, error: null } : { args: [], error: 'required' };
}

export function validate(o: Options): FieldError[] {
  const errors: FieldError[] = [];
  const add = (field: Field, code: ErrorCode | null): void => {
    if (code) errors.push({ field, code });
  };
  // le immagini .NET non hanno un tag generico con la variante Alpine: serve il numero
  add('version', o.lang === 'dotnet' && o.version.trim().toLowerCase() === 'latest' ? 'number' : tagError(o.version.trim()));
  if (needsVersion2(o)) add('version2', tagError(o.version2.trim()));
  const port = o.port.trim();
  add('port', /^[1-9]\d{0,4}$/.test(port) && Number(port) <= 65535 ? null : 'port');
  if (o.healthcheck) add('healthPath', /^\/[A-Za-z0-9._~/?=&%-]{0,200}$/.test(o.healthPath.trim()) ? null : 'path');
  add('command', commandArgs(o.command).error);
  if (usesBuildCommand(o)) {
    const build = o.buildCommand.trim();
    if (!build && o.lang === 'static') add('buildCommand', 'required');
    // una riga sola: «\» finale unirebbe la riga dopo, «<<» aprirebbe un heredoc
    else if (/[\r\n]|\\$|<</.test(build) || build.length > MAX_COMMAND) add('buildCommand', 'line');
  }
  if (o.lang === 'static') add('dir', trimDir(o.dir) && isSafeDir(trimDir(o.dir)) && !(o.staticBuild && trimDir(o.dir) === '.') ? null : 'dir');
  if (o.lang === 'php' && trimDir(o.publicDir)) add('publicDir', isSafeDir(trimDir(o.publicDir)) && trimDir(o.publicDir) !== '.' ? null : 'dir');
  if (o.lang === 'go') add('goPackage', /^\.(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/.test(o.goPackage.trim()) ? null : 'package');
  return errors;
}

export function warnings(o: Options): Warning[] {
  const out: Warning[] = [];
  const versions = needsVersion2(o) ? [o.version, o.version2] : [o.version];
  if (versions.some((v) => v.trim().toLowerCase() === 'latest')) out.push('latest');
  if (Number(o.port) > 0 && Number(o.port) < 1024) out.push('lowPort');
  if (commandArgs(o.command).args.some((a) => a.includes('$'))) out.push('variable');
  return out;
}

/** Tag con suffisso; `latest` non si combina (`node:latest-alpine` non esiste): resta la sola variante. */
export const tag = (version: string, suffix: string): string => {
  const v = version.trim();
  return v.toLowerCase() === 'latest' ? suffix || 'latest' : suffix ? `${v}-${suffix}` : v;
};

export const exec = (args: readonly string[]): string => `[${args.map((a) => JSON.stringify(a)).join(', ')}]`;

const INSTALL: Record<string, { files: string; setup: string[]; install: string; prune: string }> = {
  npm: { files: 'package.json package-lock.json', setup: [], install: 'npm ci', prune: 'npm prune --omit=dev' },
  pnpm: {
    // il file del workspace è facoltativo: il carattere jolly non fallisce se manca
    files: 'package.json pnpm-lock.yaml pnpm-workspace.yaml*',
    setup: ['ENV CI=true', 'RUN npm install -g pnpm'],
    install: 'pnpm install --frozen-lockfile',
    prune: 'pnpm prune --prod --ignore-scripts',
  },
  yarn: {
    files: 'package.json yarn.lock',
    setup: ['RUN npm install -g --force yarn@1'],
    install: 'yarn install --frozen-lockfile',
    prune: 'yarn install --frozen-lockfile --production --ignore-scripts --prefer-offline',
  },
};

/** Stadi Node: dipendenze (in cache finché non cambia il file di blocco) e compilazione. */
function nodeStages(o: Options, version: string): string[] {
  const pm = INSTALL[o.pm] ?? INSTALL['npm'];
  return [
    `FROM node:${tag(version, 'alpine')} AS deps`,
    'WORKDIR /app',
    ...pm.setup,
    `COPY ${pm.files} ./`,
    `RUN ${pm.install}`,
    '',
    'FROM deps AS build',
    'COPY . .',
    ...(o.buildCommand.trim() ? [`RUN ${o.buildCommand.trim()}`] : []),
  ];
}

function healthcheck(o: Options): string[] {
  if (!o.healthcheck) return [];
  const url = `http://127.0.0.1:${o.port.trim()}${o.healthPath.trim()}`;
  let test: string[];
  if (o.lang === 'node') test = ['node', '-e', `fetch('${url}').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))`];
  else if (o.lang === 'python') test = ['python', '-c', `import urllib.request; urllib.request.urlopen('${url}', timeout=3)`];
  else if (o.lang === 'php') test = ['curl', '-fsS', '-o', '/dev/null', url];
  else test = ['wget', '-q', '-O', '/dev/null', url];
  return [`HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD ${exec(test)}`];
}

/** Ultime righe dello stadio finale. */
const tail = (o: Options, user: string): string[] => [
  `USER ${user}`,
  `EXPOSE ${o.port.trim()}`,
  ...healthcheck(o),
  `CMD ${exec(commandArgs(o.command).args)}`,
];

function nodeFile(o: Options): string[] {
  const pm = INSTALL[o.pm] ?? INSTALL['npm'];
  return [
    ...nodeStages(o, o.version),
    `RUN ${pm.prune}`,
    '',
    `FROM node:${tag(o.version, 'alpine')}`,
    `ENV NODE_ENV=production PORT=${o.port.trim()}`,
    'WORKDIR /app',
    'COPY --from=build /app ./',
    ...tail(o, 'node'),
  ];
}

function pythonFile(o: Options): string[] {
  const image = `python:${tag(o.version, 'slim')}`;
  let build: string[];
  let venv = '/app/.venv';
  if (o.pm === 'poetry') {
    build = [
      'ENV POETRY_VIRTUALENVS_IN_PROJECT=true',
      'RUN pip install --no-cache-dir poetry',
      'COPY pyproject.toml poetry.lock ./',
      'RUN poetry install --only main --no-root --no-interaction',
    ];
  } else if (o.pm === 'uv') {
    build = [
      'ENV UV_PYTHON_DOWNLOADS=never UV_LINK_MODE=copy',
      'RUN pip install --no-cache-dir uv',
      'COPY pyproject.toml uv.lock ./',
      'RUN uv sync --frozen --no-dev --no-install-project',
    ];
  } else {
    venv = '/venv';
    build = ['RUN python -m venv /venv', 'COPY requirements.txt ./', 'RUN /venv/bin/pip install --no-cache-dir -r requirements.txt'];
  }
  return [
    `FROM ${image} AS build`,
    'WORKDIR /app',
    ...build,
    '',
    `FROM ${image}`,
    `ENV PATH=${venv}/bin:$PATH PYTHONUNBUFFERED=1 PORT=${o.port.trim()}`,
    'WORKDIR /app',
    'RUN useradd --system --uid 10001 --no-create-home app',
    `COPY --from=build ${venv} ${venv}`,
    'COPY . .',
    ...tail(o, 'app'),
  ];
}

function goFile(o: Options): string[] {
  return [
    `FROM golang:${tag(o.version, 'alpine')} AS build`,
    'WORKDIR /src',
    'COPY go.mod go.sum* ./',
    'RUN go mod download',
    'COPY . .',
    `RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/app ${o.goPackage.trim()}`,
    '',
    `FROM alpine:${tag(o.version2, '')}`,
    `ENV PORT=${o.port.trim()}`,
    'WORKDIR /app',
    'RUN adduser -D -H -u 10001 app',
    'COPY --from=build /out/app /app/app',
    ...tail(o, 'app'),
  ];
}

const COPY_JAR = (from: string): string =>
  `RUN find ${from} -maxdepth 1 -name '*.jar' ! -name '*-plain.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar' -exec cp {} /app.jar \\;`;

function javaFile(o: Options): string[] {
  const latest = o.version.trim().toLowerCase() === 'latest';
  const build =
    o.pm === 'gradle'
      ? [
          `FROM gradle:${latest ? 'latest' : 'jdk' + o.version.trim()} AS build`,
          'WORKDIR /src',
          'COPY build.gradle* settings.gradle* ./',
          'RUN gradle --no-daemon dependencies',
          'COPY . .',
          'RUN gradle --no-daemon build -x test',
          COPY_JAR('build/libs'),
        ]
      : [
          `FROM maven:${latest ? 'latest' : '3-eclipse-temurin-' + o.version.trim()} AS build`,
          'WORKDIR /src',
          'COPY pom.xml ./',
          'RUN mvn -B dependency:go-offline',
          'COPY . .',
          'RUN mvn -B package -DskipTests',
          COPY_JAR('target'),
        ];
  return [
    ...build,
    '',
    `FROM eclipse-temurin:${latest ? 'latest' : o.version.trim() + '-jre-alpine'}`,
    '# Spring Boot reads SERVER_PORT',
    `ENV SERVER_PORT=${o.port.trim()}`,
    'WORKDIR /app',
    'RUN adduser -D -H -u 10001 app 2>/dev/null || useradd --system --uid 10001 --no-create-home app',
    'COPY --from=build /app.jar /app/app.jar',
    ...tail(o, 'app'),
  ];
}

function phpFile(o: Options): string[] {
  const composer = o.pm === 'composer';
  const port = o.port.trim();
  const dir = trimDir(o.publicDir);
  const build = composer
    ? [
        `FROM composer:${tag(o.version2, '')} AS build`,
        'WORKDIR /app',
        'COPY composer.json composer.lock* ./',
        'RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --ignore-platform-reqs',
        'COPY . .',
        'RUN composer dump-autoload --optimize --no-dev',
        '',
      ]
    : [];
  return [
    ...build,
    `FROM php:${tag(o.version, 'apache')}`,
    'RUN a2enmod rewrite \\',
    ` && sed -ri '/<Directory \\/var\\/www\\/>/,/<\\/Directory>/ s/AllowOverride None/AllowOverride All/' /etc/apache2/apache2.conf`,
    ...(port === '80'
      ? []
      : [
          `RUN sed -ri 's/^Listen 80$/Listen ${port}/' /etc/apache2/ports.conf \\`,
          ` && sed -ri 's/<VirtualHost \\*:80>/<VirtualHost *:${port}>/' /etc/apache2/sites-available/000-default.conf`,
        ]),
    ...(dir ? [`RUN sed -ri 's!/var/www/html!/var/www/html/${dir}!' /etc/apache2/sites-available/000-default.conf`] : []),
    'WORKDIR /var/www/html',
    composer ? 'COPY --from=build /app ./' : 'COPY . .',
    ...tail(o, 'www-data'),
  ];
}

function dotnetFile(o: Options): string[] {
  return [
    `FROM mcr.microsoft.com/dotnet/sdk:${tag(o.version, 'alpine')} AS build`,
    'WORKDIR /src',
    'COPY *.csproj ./',
    'RUN dotnet restore',
    'COPY . .',
    'RUN dotnet publish -c Release -o /out --no-restore',
    '',
    `FROM mcr.microsoft.com/dotnet/aspnet:${tag(o.version, 'alpine')}`,
    `ENV ASPNETCORE_HTTP_PORTS=${o.port.trim()}`,
    'WORKDIR /app',
    'COPY --from=build /out ./',
    // utente non root già presente nelle immagini .NET dalla versione 8
    ...tail(o, '$APP_UID'),
  ];
}

function staticFile(o: Options): string[] {
  const dir = trimDir(o.dir);
  const source = o.staticBuild ? `--from=build /app/${dir}/` : dir === '.' ? '.' : `${dir}/`;
  return [
    ...(o.staticBuild ? [...nodeStages(o, o.version2), ''] : []),
    `FROM nginxinc/nginx-unprivileged:${tag(o.version, 'alpine')}`,
    'COPY <<"EOF" /etc/nginx/conf.d/default.conf',
    'server {',
    `    listen ${o.port.trim()};`,
    '    root /usr/share/nginx/html;',
    '    index index.html;',
    '    location / {',
    `        try_files $uri $uri/ ${o.spa ? '/index.html' : '=404'};`,
    '    }',
    '}',
    'EOF',
    `COPY ${source} /usr/share/nginx/html/`,
    ...tail(o, '101'),
  ];
}

const FILES: Record<Lang, (o: Options) => string[]> = {
  node: nodeFile,
  python: pythonFile,
  go: goFile,
  java: javaFile,
  php: phpFile,
  dotnet: dotnetFile,
  static: staticFile,
};

/** Il Dockerfile, o null se qualche campo non è valido. */
export function dockerfile(o: Options): string | null {
  if (validate(o).length) return null;
  return ['# syntax=docker/dockerfile:1', ...FILES[o.lang](o)].join('\n') + '\n';
}

/** File di blocco e manifesti che il Dockerfile si aspetta di trovare nel progetto. */
export function requiredFiles(o: Options): string[] {
  if (usesBuildCommand(o)) return (INSTALL[o.pm] ?? INSTALL['npm']).files.split(' ').filter((f) => !f.endsWith('*'));
  if (o.lang === 'python') return o.pm === 'poetry' ? ['pyproject.toml', 'poetry.lock'] : o.pm === 'uv' ? ['pyproject.toml', 'uv.lock'] : ['requirements.txt'];
  if (o.lang === 'go') return ['go.mod'];
  if (o.lang === 'java') return o.pm === 'gradle' ? ['build.gradle / build.gradle.kts'] : ['pom.xml'];
  if (o.lang === 'php') return o.pm === 'composer' ? ['composer.json'] : [];
  if (o.lang === 'dotnet') return ['*.csproj'];
  return [];
}

export function dockerignore(o: Options): string {
  const lines = ['**/.git', '**/.gitignore', '**/.env', '**/.env.*', '*.log', '**/.DS_Store', 'Dockerfile', '.dockerignore'];
  const node = ['**/node_modules', 'coverage'];
  // `dist` si esclude solo se la compilazione avviene nell'immagine: altrimenti potrebbe essere ciò che si avvia
  const built = o.buildCommand.trim() ? ['dist', '.next'] : [];
  if (o.lang === 'node') lines.push(...node, ...built);
  if (o.lang === 'static') lines.push(...node, ...(o.staticBuild ? built : []));
  if (o.lang === 'python') lines.push('**/__pycache__', '**/*.pyc', '.venv', 'venv', '.pytest_cache');
  if (o.lang === 'go') lines.push('*.test', '*.out');
  if (o.lang === 'java') lines.push('target', 'build', '.gradle');
  // senza Composer la cartella vendor è quella dell'utente e va copiata
  if (o.lang === 'php' && o.pm === 'composer') lines.push('vendor');
  if (o.lang === 'dotnet') lines.push('**/bin', '**/obj');
  return lines.join('\n') + '\n';
}
