// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Blocco server di nginx: logica pura. Ogni valore scritto dall'utente è validato prima di entrare nella configurazione.

export const PRESETS = ['static', 'spa', 'proxy', 'php', 'redirect'] as const;
export type Preset = (typeof PRESETS)[number];
export const WWW_MODES = ['none', 'toWww', 'toRoot'] as const;
export const HTTP2_MODES = ['listen', 'directive', 'off'] as const;

export interface NginxConfig {
  preset: Preset;
  domains: string;
  root: string;
  upstream: string;
  websocket: boolean;
  phpSocket: string;
  target: string;
  keepPath: boolean;
  https: boolean;
  cert: string;
  certKey: string;
  redirectHttp: boolean;
  www: (typeof WWW_MODES)[number];
  http2: (typeof HTTP2_MODES)[number];
  ipv6: boolean;
  gzip: boolean;
  staticCache: boolean;
  cacheDays: string;
  immutable: boolean;
  securityHeaders: boolean;
  hsts: boolean;
  subdomains: boolean;
  maxBody: string;
}

export const DEFAULT_CONFIG: NginxConfig = {
  preset: 'static', domains: 'example.com', root: '/var/www/example.com', upstream: 'http://127.0.0.1:3000', websocket: false,
  phpSocket: 'unix:/run/php/php-fpm.sock', target: 'https://www.example.org', keepPath: true, https: false,
  cert: '/etc/ssl/certs/example.com.fullchain.pem', certKey: '/etc/ssl/private/example.com.key', redirectHttp: true, www: 'none',
  http2: 'listen', ipv6: true, gzip: true, staticCache: true, cacheDays: '30', immutable: false, securityHeaders: true, hsts: false,
  subdomains: false, maxBody: '',
};

export interface Issue {
  level: 'error' | 'warn';
  code: string;
  field?: keyof NginxConfig;
  params?: Record<string, string | number>;
}
export interface NginxResult {
  config: string;
  fileName: string;
  commands: string;
  /** Direttive presenti, per le spiegazioni. */
  directives: string[];
  issues: Issue[];
}

type Block = { head: string; body: (string | Block)[] };

const render = (nodes: (string | Block)[], depth = 0): string =>
  nodes
    .map((n) => (typeof n === 'string' ? (n ? `${'    '.repeat(depth)}${n}` : '') : `${'    '.repeat(depth)}${n.head} {\n${render(n.body, depth + 1)}\n${'    '.repeat(depth)}}`))
    .join('\n');

/** Nome di host in ASCII, con `*.` davanti facoltativo; `_` è il nome «di riserva». */
export function isServerName(name: string): boolean {
  if (name === '_') return true;
  const host = name.startsWith('*.') ? name.slice(2) : name;
  if (name.length > 253 || !host) return false;
  return host.split('.').every((l) => /^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?$/i.test(l));
}

/**
 * Percorso assoluto pronto per la configurazione: con spazi va tra virgolette.
 * null se contiene caratteri che cambierebbero la sintassi (`;`, graffe, virgolette, `$`, barra rovesciata).
 */
export function nginxPath(path: string): string | null {
  // eslint-disable-next-line no-control-regex
  if (!path.startsWith('/') || path.length > 500 || /[;{}"'\\$\u0000-\u001f\u007f]/.test(path)) return null;
  return /[\s#]/.test(path) ? `"${path}"` : path;
}

const HOST = String.raw`(?:[a-z0-9_](?:[a-z0-9_.-]*[a-z0-9_])?|\[[0-9a-f:.]+\])(?::(\d{1,5}))?`;

function validPort(port: string | undefined): boolean {
  return port === undefined || (Number(port) >= 1 && Number(port) <= 65535);
}

/** Indirizzo di `proxy_pass`: http(s)://host[:porta][/percorso] oppure http://unix:/percorso.sock */
export function isUpstream(url: string): boolean {
  if (/^https?:\/\/unix:\/[^\s;{}"'\\$#]+$/.test(url)) return true;
  const m = new RegExp(`^https?://${HOST}(/[^\\s;{}"'\\\\$#]*)?$`, 'i').exec(url);
  return !!m && validPort(m[1]);
}

/** Destinazione di `fastcgi_pass`: unix:/percorso oppure host:porta. */
export function isFastcgi(addr: string): boolean {
  if (/^unix:\/[^\s;{}"'\\$#]+$/.test(addr)) return true;
  const m = new RegExp(`^${HOST}$`, 'i').exec(addr);
  return !!m && m[1] !== undefined && validPort(m[1]);
}

const STATIC_FILES = String.raw`\.(?:css|js|mjs|map|json|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf)$`;
const GZIP_TYPES = 'text/plain text/css application/javascript application/json application/xml image/svg+xml';

/** Commenti scritti nella configurazione, nella lingua della pagina. */
export interface Comments {
  inherit: string;
  repeated: string;
}

export function buildConfig(cfg: NginxConfig, comments: Comments): NginxResult {
  const issues: Issue[] = [];
  const error = (code: string, field: keyof NginxConfig, params?: Issue['params']) => issues.push({ level: 'error', code, field, params });
  const warn = (code: string, params?: Issue['params']) => issues.push({ level: 'warn', code, params });

  const names = [...new Set(cfg.domains.toLowerCase().split(/[\s,]+/).filter(Boolean))];
  if (!names.length) error('empty', 'domains');
  const badName = names.find((n) => !isServerName(n));
  if (badName) error('domain', 'domains', { value: badName.slice(0, 80) });

  const preset = cfg.preset;
  const redirect = preset === 'redirect';
  const usesRoot = preset === 'static' || preset === 'spa' || preset === 'php';
  const path = (field: 'root' | 'cert' | 'certKey'): string => {
    const value = cfg[field].trim();
    if (!value) error('empty', field);
    const out = nginxPath(value);
    if (value && out === null) error('path', field);
    return out ?? '';
  };

  // --- nome principale e redirezione fra www e dominio nudo ---
  let main = names;
  let alias = '';
  if (cfg.www !== 'none' && names.length) {
    const first = names[0];
    if (first === '_' || first.startsWith('*.') || !first.includes('.')) error('wwwName', 'domains');
    else {
      const bare = first.replace(/^www\./, '');
      const [canonical, other] = cfg.www === 'toWww' ? [`www.${bare}`, bare] : [bare, `www.${bare}`];
      alias = other;
      main = [canonical, ...names.filter((n) => n !== canonical && n !== other && n !== first)];
    }
  }
  const primary = (main[0] ?? '').replace(/^\*\./, '');
  if (cfg.https && main[0] === '_') error('httpsName', 'domains');

  let cert = '';
  let key = '';
  if (cfg.https) {
    cert = path('cert');
    key = path('certKey');
    if (alias) warn('certBoth', { name: alias });
  } else if (cfg.hsts && cfg.securityHeaders) warn('hstsNoHttps');

  let target = '';
  if (redirect) {
    target = cfg.target.trim().replace(/\/+$/, '');
    if (!isUpstream(target) || target.includes('//unix:')) error('target', 'target');
    else {
      const m = /^(https?):\/\/([^/:]+)/i.exec(target);
      const loops = m && [...main, alias].includes(m[2].toLowerCase()) && (m[1].toLowerCase() === (cfg.https ? 'https' : 'http') || (cfg.https && cfg.redirectHttp));
      if (loops) error('loop', 'target');
    }
  }

  let maxBody = '';
  if (cfg.maxBody.trim() && !redirect) {
    maxBody = cfg.maxBody.trim().toLowerCase();
    if (!/^\d{1,6}[kmg]?$/.test(maxBody)) error('maxBody', 'maxBody');
    else if (/^0[kmg]?$/.test(maxBody)) warn('unlimitedBody');
  }

  const listen = (port: 80 | 443): string[] => {
    const flags = port === 443 ? ` ssl${cfg.http2 === 'listen' ? ' http2' : ''}` : '';
    const out = [`listen ${port}${flags};`];
    if (cfg.ipv6) out.push(`listen [::]:${port}${flags};`);
    if (port === 443 && cfg.http2 === 'directive') out.push('http2 on;');
    return out;
  };
  const tls = () => [`ssl_certificate ${cert};`, `ssl_certificate_key ${key};`];

  const headers: string[] = [];
  if (cfg.securityHeaders) {
    headers.push(
      'add_header X-Content-Type-Options "nosniff" always;',
      'add_header X-Frame-Options "SAMEORIGIN" always;',
      'add_header Referrer-Policy "strict-origin-when-cross-origin" always;',
      'add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;',
    );
    if (cfg.https && cfg.hsts) {
      headers.push(`add_header Strict-Transport-Security "max-age=31536000${cfg.subdomains ? '; includeSubDomains' : ''}" always;`);
      warn('hsts');
    }
  }

  const blocks: (string | Block)[] = [];
  const server = (body: (string | Block)[]) => {
    if (blocks.length) blocks.push('');
    blocks.push({ head: 'server', body });
  };

  // la variabile ha il nome del sito: due file con la stessa «map» non si pestano i piedi
  const upgrade = `$connection_upgrade_${primary.replace(/[^a-z0-9]/g, '_') || 'site'}`;
  if (preset === 'proxy' && cfg.websocket) {
    blocks.push({ head: `map $http_upgrade ${upgrade}`, body: ['default upgrade;', "''      close;"] });
  }

  const scheme = cfg.https ? 'https' : 'http';
  if (cfg.https && cfg.redirectHttp) {
    const host = alias ? main[0] : '$host';
    server([...listen(80), `server_name ${[...main, ...(alias ? [alias] : [])].join(' ')};`, '', `return 301 https://${host}$request_uri;`]);
  }
  if (alias) {
    // senza il rinvio generale a HTTPS, questo blocco reindirizza anche le richieste sulla porta 80
    const plain = !cfg.https || !cfg.redirectHttp ? listen(80) : [];
    const body = [...plain, ...(cfg.https ? listen(443) : []), `server_name ${alias};`];
    if (cfg.https) body.push('', ...tls());
    body.push('', `return 301 ${scheme}://${main[0]}$request_uri;`);
    server(body);
  }

  const body: (string | Block)[] = [];
  const section = (...lines: (string | Block)[]) => {
    if (!lines.length) return;
    if (body.length) body.push('');
    body.push(...lines);
  };
  // HTTPS senza rinvio: lo stesso blocco risponde anche in chiaro
  const plain = !cfg.https || !cfg.redirectHttp ? listen(80) : [];
  section(...plain, ...(cfg.https ? listen(443) : []), `server_name ${main.join(' ')};`);
  if (cfg.https) section(...tls());

  if (redirect) {
    section(...headers);
    section(`return 301 ${target}${cfg.keepPath ? '$request_uri' : ''};`);
  } else {
    if (usesRoot) section(`root ${path('root')};`, `index ${preset === 'php' ? 'index.php index.html' : 'index.html'};`);
    if (maxBody) section(`client_max_body_size ${maxBody};`);
    if (cfg.gzip) section('gzip on;', 'gzip_vary on;', 'gzip_proxied any;', 'gzip_min_length 1024;', `gzip_types ${GZIP_TYPES};`);
    if (headers.length) section(`# ${comments.inherit}`, ...headers);

    // l'ordine delle location con espressione regolare conta: vince la prima che corrisponde
    section({ head: 'location ~ /\\.(?!well-known(?:/|$))', body: ['deny all;'] });

    if (preset === 'proxy') {
      const upstream = cfg.upstream.trim();
      if (!isUpstream(upstream)) error('upstream', 'upstream');
      else if (/^https?:\/\/(?!unix:)[^/]+\//i.test(upstream)) warn('upstreamPath');
      if (/^https:/i.test(upstream)) warn('upstreamTls');
      section({
        head: 'location /',
        body: [
          `proxy_pass ${upstream};`,
          'proxy_http_version 1.1;',
          'proxy_set_header Host $host;',
          'proxy_set_header X-Real-IP $remote_addr;',
          'proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;',
          'proxy_set_header X-Forwarded-Proto $scheme;',
          'proxy_set_header X-Forwarded-Host $host;',
          ...(cfg.websocket ? ['proxy_set_header Upgrade $http_upgrade;', `proxy_set_header Connection ${upgrade};`, 'proxy_read_timeout 3600s;'] : []),
        ],
      });
    } else {
      if (preset === 'php') {
        const socket = cfg.phpSocket.trim();
        if (!isFastcgi(socket)) error('fastcgi', 'phpSocket');
        section({
          head: 'location ~ \\.php$',
          body: ['try_files $uri =404;', 'include fastcgi_params;', 'fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;', `fastcgi_pass ${socket};`],
        });
      }
      if (cfg.staticCache) {
        const days = /^\d{1,4}$/.test(cfg.cacheDays.trim()) ? Number(cfg.cacheDays) : 0;
        if (days < 1 || days > 3650) error('cacheDays', 'cacheDays');
        const cache = cfg.immutable
          ? [
              `add_header Cache-Control "public, max-age=${days * 86400}, immutable";`,
              ...(headers.length ? [`# ${comments.repeated}`, ...headers] : []),
            ]
          : [`expires ${days}d;`];
        if (cfg.immutable) warn('immutable');
        section({ head: `location ~* ${STATIC_FILES}`, body: [...cache, 'try_files $uri =404;'] });
      }
      if (preset === 'spa') {
        section(
          { head: 'location = /index.html', body: ['expires -1;'] },
          { head: 'location /', body: ['try_files $uri $uri/ /index.html;'] },
        );
      } else {
        section({ head: 'location /', body: [`try_files $uri $uri/ ${preset === 'php' ? '/index.php?$query_string' : '=404'};`] });
      }
    }
  }
  server(body);

  if (usesRoot && /^\/(home|root)\//.test(cfg.root.trim())) warn('homeRoot');

  const failed = issues.some((i) => i.level === 'error');
  const config = failed ? '' : `${render(blocks)}\n`;
  const fileName = `${/^[a-z0-9.-]+$/.test(primary) ? primary : 'site'}.conf`;
  const commands = failed ? '' : `sudo cp ${fileName} /etc/nginx/conf.d/\nsudo nginx -t && sudo systemctl reload nginx`;
  const directives = [...new Set([...config.matchAll(/^\s*([a-z_0-9]+)[\s;]/gm)].map((m) => m[1]))].filter((d) => d !== 'default');
  return { config, fileName, commands, directives, issues };
}
