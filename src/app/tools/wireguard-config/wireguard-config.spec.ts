// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { base64ToBytes, bytesToBase64 } from '../../shared/base64';
import {
  DEFAULT_SETTINGS, MAX_CLIENTS, build, clamp, derivePublicKey, endpointHost, fileNames, generateKeyPair, generatePsk, isKey, parseAllowed,
  parseDns, parseNetwork4, parseNetwork6, supportsX25519, type Client, type KeyPair, type WgSettings,
} from './wireguard-config';

const hex = (h: string) => Uint8Array.from(h.match(/../g)!.map((b) => parseInt(b, 16)));
const b64 = (h: string) => bytesToBase64(hex(h));
/** Chiave finta ma valida, riconoscibile. */
const fake = (n: number) => bytesToBase64(new Uint8Array(32).fill(n));
const SERVER: KeyPair = { priv: fake(1), pub: fake(2) };
const client = (name: string, n: number): Client => ({ name, priv: fake(n), pub: fake(n + 1), psk: fake(n + 2) });
const settings = (p: Partial<WgSettings> = {}): WgSettings => ({ ...DEFAULT_SETTINGS, endpoint: 'vpn.example.com', ...p });
const ok = (s: WgSettings, clients = [client('Telefono', 10)]) => {
  const r = build(s, SERVER, clients);
  if (!r.ok) throw new Error(r.errors.join());
  return r;
};
const errors = (s: WgSettings, server = SERVER, clients = [client('a', 10)]) => {
  const r = build(s, server, clients);
  return r.ok ? [] : r.errors;
};

describe('chiavi', () => {
  // RFC 7748 §6.1
  it('ricava le chiavi pubbliche di Alice e Bob', async () => {
    await expect(derivePublicKey(b64('77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a'))).resolves.toBe(
      b64('8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a'),
    );
    await expect(derivePublicKey(b64('5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb'))).resolves.toBe(
      b64('de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f'),
    );
  });

  it('riconosce solo base64 canonico di 32 byte', () => {
    expect(isKey(fake(7))).toBe(true);
    for (const bad of ['', 'abc', fake(7).slice(0, -1), fake(7) + '=', 'A'.repeat(42) + 'B=', ' ' + fake(7), bytesToBase64(new Uint8Array(31))]) expect(isKey(bad)).toBe(false);
  });

  it('genera coppie coerenti e già normalizzate', async () => {
    expect(await supportsX25519()).toBe(true);
    const k = await generateKeyPair();
    expect(isKey(k.priv) && isKey(k.pub)).toBe(true);
    const raw = base64ToBytes(k.priv);
    expect(Array.from(clamp(raw))).toEqual(Array.from(raw));
    await expect(derivePublicKey(k.priv)).resolves.toBe(k.pub);
    expect(isKey(generatePsk())).toBe(true);
    expect(generatePsk()).not.toBe(generatePsk());
  });
});

describe('indirizzi', () => {
  it('legge le reti e le riporta all’indirizzo di rete', () => {
    expect(parseNetwork4('10.8.0.77/24')).toEqual({ base: 0x0a080000, prefix: 24 });
    for (const bad of ['10.8.0.0', '10.8.0.0/31', '10.8.0.0/7', '10.8.0.256/24', '']) expect(parseNetwork4(bad)).toBeNull();
    expect(parseNetwork6('fd12:3456::9/64')?.prefix).toBe(64);
    for (const bad of ['fd12::', 'fd12::/128', 'fd12::/32', '10.0.0.0/64']) expect(parseNetwork6(bad)).toBeNull();
  });

  it('AllowedIPs personalizzati', () => {
    expect(parseAllowed('192.168.1.5/24, fd00::1/64 10.0.0.1')).toEqual(['192.168.1.0/24', 'fd00::/64', '10.0.0.1/32']);
    for (const bad of ['', '10.0.0.0/33', 'ciao', '10.0.0.0/8; rm']) expect(parseAllowed(bad)).toBeNull();
  });

  it('endpoint e DNS', () => {
    expect(endpointHost(' vpn.example.com ')).toBe('vpn.example.com');
    expect(endpointHost('203.0.113.7')).toBe('203.0.113.7');
    expect(endpointHost('2001:db8::1')).toBe('[2001:db8::1]');
    expect(endpointHost('[2001:db8::1]')).toBe('[2001:db8::1]');
    for (const bad of ['', '1.2.3', 'vpn.example.com:51820', '[vpn]', 'a b', 'x\ny', 'http://x.it']) expect(endpointHost(bad)).toBeNull();
    expect(parseDns('1.1.1.1, fd00::53 lan.example')).toEqual(['1.1.1.1', 'fd00::53', 'lan.example']);
    expect(parseDns('')).toEqual([]);
    expect(parseDns('1.1.1.1;reboot')).toBeNull();
  });

  it('nomi dei file validi e unici', () => {
    expect(fileNames(['Telefono di Zoë', 'telefono di zoe', 'wg0', '***', 'a'.repeat(30), 'a'.repeat(30)])).toEqual([
      'telefono-di-zoe.conf', 'telefono-di-z-2.conf', 'wg0-2.conf', 'client4.conf', 'aaaaaaaaaaaaaaa.conf', 'aaaaaaaaaaaaa-2.conf',
    ]);
  });
});

describe('file', () => {
  it('server e client', () => {
    const r = ok(settings({ dns: '10.8.0.1' }), [client('Telefono', 10), client('Portatile', 20)]);
    expect(r.server.text).toBe(
      `[Interface]\nAddress = 10.8.0.1/24\nListenPort = 51820\nPrivateKey = ${fake(1)}\n\n` +
        `[Peer]\n# Telefono\nPublicKey = ${fake(11)}\nPresharedKey = ${fake(12)}\nAllowedIPs = 10.8.0.2/32\n\n` +
        `[Peer]\n# Portatile\nPublicKey = ${fake(21)}\nPresharedKey = ${fake(22)}\nAllowedIPs = 10.8.0.3/32\n`,
    );
    expect(r.clients[0].name).toBe('telefono.conf');
    expect(r.clients[0].text).toBe(
      `[Interface]\n# Telefono\nPrivateKey = ${fake(10)}\nAddress = 10.8.0.2/32\nDNS = 10.8.0.1\n\n[Peer]\nPublicKey = ${fake(2)}\n` +
        `PresharedKey = ${fake(12)}\nEndpoint = vpn.example.com:51820\nAllowedIPs = 0.0.0.0/0, ::/0\nPersistentKeepalive = 25\n`,
    );
    expect(r.server.text).not.toContain('PostUp');
  });

  it('IPv6, solo VPN, senza chiave precondivisa e senza keepalive', () => {
    const r = ok(settings({ network6: 'fd00:8::/64', allowedMode: 'vpn', usePsk: false, keepalive: '0' }));
    expect(r.server.text).toContain('Address = 10.8.0.1/24, fd00:8::1/64');
    expect(r.server.text).toContain('AllowedIPs = 10.8.0.2/32, fd00:8::2/128');
    expect(r.clients[0].text).toContain('AllowedIPs = 10.8.0.0/24, fd00:8::/64');
    expect(r.clients[0].text).not.toMatch(/PresharedKey|Keepalive|DNS/);
  });

  it('inoltro e NAT con le regole da togliere alla chiusura', () => {
    const t = ok(settings({ nat: true, iface: 'ens3', network6: 'fd00:8::/64' })).server.text;
    expect(t).toContain('PostUp = iptables -A FORWARD -i %i -j ACCEPT;');
    expect(t).toContain('iptables -t nat -A POSTROUTING -s 10.8.0.0/24 -o ens3 -j MASQUERADE');
    expect(t).toContain('ip6tables -t nat -D POSTROUTING -s fd00:8::/64 -o ens3 -j MASQUERADE');
  });

  it('un nome non può aggiungere righe al file', () => {
    const r = ok(settings(), [client('a\nPostUp = reboot', 10)]);
    expect(r.server.text.split('\n').filter((l) => l.startsWith('PostUp'))).toEqual([]);
  });

  it('segnala gli errori', () => {
    expect(errors(settings({ network4: 'x', network6: 'y', endpoint: '', port: '0', dns: '!', keepalive: '-1' }))).toEqual([
      'network4', 'network6', 'endpoint', 'port', 'dns', 'keepalive',
    ]);
    expect(errors(settings({ allowedMode: 'custom' }))).toEqual(['allowed']);
    expect(errors(settings({ nat: true, iface: 'eth0; reboot' }))).toEqual(['iface']);
    expect(errors(settings(), { priv: '', pub: '' })).toEqual(['serverKey']);
    expect(errors(settings(), SERVER, [{ ...client('a', 10), pub: '' }])).toEqual(['clientKey']);
    expect(errors(settings(), SERVER, [{ ...client('a', 10), psk: 'x' }])).toEqual(['psk']);
    expect(errors(settings(), SERVER, [client('a', 10), client('b', 10)])).toEqual(['duplicateKey']);
    expect(errors(settings(), SERVER, [])).toEqual(['noClients']);
  });

  it('la rete deve contenere tutti', () => {
    expect(errors(settings({ network4: '10.0.0.0/30' }), SERVER, [client('a', 10)])).toEqual([]);
    expect(errors(settings({ network4: '10.0.0.0/30' }), SERVER, [client('a', 10), client('b', 20)])).toEqual(['tooMany']);
    const many = Array.from({ length: MAX_CLIENTS + 1 }, (_, i) => client('c', 10 + i * 3));
    expect(errors(settings(), SERVER, many)).toContain('tooMany');
  });
});
