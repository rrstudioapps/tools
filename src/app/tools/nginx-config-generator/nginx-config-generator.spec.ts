// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_CONFIG, buildConfig, isFastcgi, isServerName, isUpstream, nginxPath, type NginxConfig } from './nginx-config-generator';

const build = (patch: Partial<NginxConfig> = {}) => buildConfig({ ...DEFAULT_CONFIG, ...patch }, { inherit: 'eredità', repeated: 'ripetute' });
const config = (patch: Partial<NginxConfig> = {}) => build(patch).config;
const codes = (patch: Partial<NginxConfig>) => build(patch).issues.map((i) => i.code);

describe('nginx: validazione', () => {
  it('nomi, percorsi e destinazioni', () => {
    for (const ok of ['_', 'example.com', '*.example.com', 'xn--citt-toa.it', 'localhost']) expect(isServerName(ok), ok).toBe(true);
    for (const bad of ['a b', 'a;b', 'città.it', 'http://a.it', '*', 'a..it']) expect(isServerName(bad), bad).toBe(false);
    expect(nginxPath('/var/www/il mio sito')).toBe('"/var/www/il mio sito"');
    for (const bad of ['relativo', '/a;b', '/a{b}', '/a"b', '/a$b', '/a\nb']) expect(nginxPath(bad), bad).toBeNull();
    for (const ok of ['http://127.0.0.1:3000', 'https://backend/api/', 'http://[::1]:80', 'http://unix:/run/a.sock']) expect(isUpstream(ok), ok).toBe(true);
    for (const bad of ['127.0.0.1:3000', 'ftp://a', 'http://a:70000', 'http://a; return 200', 'http://a/$uri']) expect(isUpstream(bad), bad).toBe(false);
    expect(isFastcgi('unix:/run/php/php-fpm.sock')).toBe(true);
    expect(isFastcgi('127.0.0.1:9000')).toBe(true);
    expect(isFastcgi('127.0.0.1')).toBe(false);
  });
  it('non lascia entrare direttive dai campi', () => {
    for (const patch of [
      { domains: 'a.it; return 200' }, { root: '/var/www; autoindex on' }, { preset: 'proxy', upstream: 'http://a;}' },
      { maxBody: '1m; deny all' }, { preset: 'redirect', target: 'https://b.it/ $x' },
    ] as Partial<NginxConfig>[]) {
      expect(config(patch), JSON.stringify(patch)).toBe('');
    }
  });
});

describe('nginx: tipi di sito', () => {
  it('sito statico', () => {
    const out = config();
    expect(out).toContain('server {\n    listen 80;\n    listen [::]:80;\n    server_name example.com;');
    expect(out).toContain('try_files $uri $uri/ =404;');
    expect(out).toContain('expires 30d;');
    expect(out).toContain('location ~ /\\.(?!well-known(?:/|$)) {');
    expect(out).not.toContain('ssl_');
    expect(build().fileName).toBe('example.com.conf');
    expect(build().directives).toContain('try_files');
  });
  it('SPA', () => {
    const out = config({ preset: 'spa' });
    expect(out).toContain('try_files $uri $uri/ /index.html;');
    expect(out).toContain('location = /index.html {\n        expires -1;');
  });
  it('reverse proxy con WebSocket', () => {
    const out = config({ preset: 'proxy', websocket: true });
    expect(out.startsWith('map $http_upgrade $connection_upgrade_example_com {')).toBe(true);
    expect(out).toContain('proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;');
    expect(out).toContain('proxy_set_header Connection $connection_upgrade_example_com;');
    expect(out).not.toContain('root ');
    expect(out).not.toContain('expires');
    expect(codes({ preset: 'proxy', upstream: 'http://a/api/' })).toContain('upstreamPath');
    expect(codes({ preset: 'proxy', upstream: 'x' })).toContain('upstream');
  });
  it('PHP-FPM', () => {
    const out = config({ preset: 'php' });
    expect(out).toContain('fastcgi_pass unix:/run/php/php-fpm.sock;');
    expect(out.indexOf('location ~ \\.php$')).toBeLessThan(out.indexOf('location ~* '));
    expect(out).toContain('/index.php?$query_string');
  });
  it('redirect e anello', () => {
    expect(config({ preset: 'redirect', target: 'https://nuovo.it/' })).toContain('return 301 https://nuovo.it$request_uri;');
    expect(config({ preset: 'redirect', keepPath: false })).toContain('return 301 https://www.example.org;');
    expect(codes({ preset: 'redirect', target: 'http://example.com' })).toContain('loop');
    expect(codes({ preset: 'redirect', www: 'toRoot', target: 'http://www.example.com' })).toContain('loop');
  });
});

describe('nginx: HTTPS, www e intestazioni', () => {
  it('HTTPS con rinvio e HTTP/2 nelle due sintassi', () => {
    const out = config({ https: true });
    expect(out).toContain('return 301 https://$host$request_uri;');
    expect(out).toContain('listen 443 ssl http2;');
    expect(out).toContain('ssl_certificate_key /etc/ssl/private/example.com.key;');
    expect(config({ https: true, http2: 'directive' })).toContain('listen [::]:443 ssl;\n    http2 on;');
    const both = config({ https: true, redirectHttp: false });
    expect(both).toContain('listen 80;\n    listen [::]:80;\n    listen 443 ssl http2;');
    expect(both).not.toContain('return 301');
  });
  it('redirect www', () => {
    const out = config({ https: true, www: 'toWww' });
    expect(out).toContain('server_name www.example.com example.com;\n\n    return 301 https://www.example.com$request_uri;');
    expect(out.match(/server \{/g)).toHaveLength(3);
    expect(config({ www: 'toRoot', domains: 'www.a.it' })).toContain('server_name www.a.it;\n\n    return 301 http://a.it$request_uri;');
    expect(codes({ www: 'toWww', domains: '_' })).toContain('wwwName');
    expect(codes({ https: true, domains: '_' })).toContain('httpsName');
  });
  it('HSTS solo con HTTPS', () => {
    expect(config({ hsts: true })).not.toContain('Strict-Transport');
    expect(config({ https: true, hsts: true, subdomains: true })).toContain('max-age=31536000; includeSubDomains');
  });
  it('ripete le intestazioni nella location con add_header', () => {
    const out = config({ immutable: true });
    expect(out.match(/X-Content-Type-Options/g)).toHaveLength(2);
    expect(out).toContain('max-age=2592000, immutable');
    expect(config().match(/X-Content-Type-Options/g)).toHaveLength(1);
  });
  it('limiti e cache', () => {
    expect(config({ maxBody: '25M' })).toContain('client_max_body_size 25m;');
    expect(codes({ maxBody: 'dieci' })).toContain('maxBody');
    expect(codes({ maxBody: '0' })).toContain('unlimitedBody');
    expect(codes({ cacheDays: '0' })).toContain('cacheDays');
  });
});
