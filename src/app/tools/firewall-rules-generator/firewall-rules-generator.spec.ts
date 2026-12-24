// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  DEFAULT_RULES, DEFAULT_SETTINGS, MAX_RULES, build, cleanComment, decodeRule, encodeRule, parseAddress, parsePorts, type Rule, type Settings,
} from './firewall-rules-generator';

const rule = (p: Partial<Rule> = {}): Rule => ({ action: 'allow', dir: 'in', proto: 'tcp', ports: '80', address: '', comment: '', ...p });
const ok = (p: Partial<Settings> = {}, rules: readonly Rule[] = DEFAULT_RULES) => {
  const r = build({ ...DEFAULT_SETTINGS, ...p }, rules);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r;
};
const errors = (p: Partial<Settings>, rules: readonly Rule[] = []) => {
  const r = build({ ...DEFAULT_SETTINGS, ...p }, rules);
  return r.ok ? [] : r.errors.map((e) => `${e.code}:${e.rule}`);
};
const at = (text: string, needle: string) => {
  const i = text.indexOf(needle);
  expect(i, needle).toBeGreaterThanOrEqual(0);
  return i;
};

describe('porte e indirizzi', () => {
  it('ordina e fonde le porte', () => {
    expect(parsePorts('443, 80, 81, 6000-6010, 6005:6020')).toEqual([[80, 81], [443, 443], [6000, 6020]]);
    for (const bad of ['', '0', '65536', '10-5', '80;reboot', 'ssh', '1,3,5,7,9,11,13,15,17,19,21,23,25,27,29,31']) expect(parsePorts(bad)).toBeNull();
  });

  it('normalizza gli indirizzi', () => {
    expect(parseAddress('192.168.1.77/24')).toEqual({ v6: false, text: '192.168.1.0/24' });
    expect(parseAddress('203.0.113.5')).toEqual({ v6: false, text: '203.0.113.5' });
    expect(parseAddress('2001:DB8::1/32')).toEqual({ v6: true, text: '2001:db8::/32' });
    for (const bad of ['', 'host', '1.2.3.4; reboot', '1.2.3.4/33', '::1/129']) expect(parseAddress(bad)).toBeNull();
  });

  it('pulisce i commenti', () => {
    expect(cleanComment('l\'app "x" $(id) `a`\\\n')).toBe('lapp x (id) a');
  });
});

describe('ufw', () => {
  it('permette SSH prima della politica predefinita e prima di attivare', () => {
    const t = ok().files.ufw;
    expect(at(t, 'ufw limit in proto tcp from any to any port 22')).toBeLessThan(at(t, 'ufw default deny incoming'));
    expect(at(t, 'ufw default deny incoming')).toBeLessThan(at(t, '\nufw enable'));
    expect(t).toContain("ufw allow in proto tcp from any to any port 80,443 comment 'web'");
    expect(t).toContain('Docker');
    expect(t).not.toContain('reset');
  });

  it('TCP e UDP: una riga per porta singola, due per liste e intervalli', () => {
    const t = ok({}, [rule({ proto: 'both', ports: '53' }), rule({ proto: 'both', ports: '6000-6010', address: '10.0.0.0/8' }), rule({ dir: 'out', action: 'deny', proto: 'any', ports: '', address: '198.51.100.9' })]).files.ufw;
    expect(t).toContain('ufw allow in from any to any port 53\n');
    expect(t).toContain('ufw allow in proto tcp from 10.0.0.0/8 to any port 6000:6010\n');
    expect(t).toContain('ufw allow in proto udp from 10.0.0.0/8 to any port 6000:6010\n');
    expect(t).toContain('ufw deny out from any to 198.51.100.9\n');
  });
});

describe('iptables e ip6tables', () => {
  it('loopback, connessioni stabilite, SSH e politica', () => {
    const { v4, v6 } = ok().files;
    for (const t of [v4, v6]) {
      expect(t).toContain('*filter\n:INPUT DROP [0:0]\n:FORWARD ACCEPT [0:0]\n:OUTPUT ACCEPT [0:0]\n-A INPUT -i lo -j ACCEPT\n');
      expect(t).toContain('--ctstate RELATED,ESTABLISHED -j ACCEPT');
      expect(t).toContain('-A INPUT -p tcp -m tcp --dport 22 -m conntrack --ctstate NEW -j ACCEPT');
      expect(t).toContain('-A INPUT -p tcp -m multiport --dports 80,443 -m comment --comment "web" -j ACCEPT');
      expect(t.endsWith('COMMIT\n')).toBe(true);
    }
    expect(v4).toContain('--icmp-type 8 -j ACCEPT');
    expect(v6).toContain('--icmpv6-type 135 -j ACCEPT');
    expect(v4).not.toContain('ipv6-icmp');
  });

  it('ogni indirizzo va solo nella sua famiglia', () => {
    const { v4, v6 } = ok({ sshSource: '2001:db8::/32' }, [rule({ address: '10.1.0.0/16', ports: '5432' })]).files;
    expect(v4).toContain('-A INPUT -s 10.1.0.0/16 -p tcp -m tcp --dport 5432 -j ACCEPT');
    expect(v4).not.toContain('--dport 22 ');
    expect(v6).toContain('-A INPUT -s 2001:db8::/32 -p tcp -m tcp --dport 22');
    expect(v6).not.toContain('5432');
  });

  it('rifiuto e uscita bloccata', () => {
    const v4 = ok({ inPolicy: 'reject', outPolicy: 'deny' }, [rule({ dir: 'out', proto: 'udp', ports: '53' })]).files.v4;
    expect(v4).toContain('-A INPUT -j REJECT');
    expect(v4).toContain(':OUTPUT DROP');
    expect(at(v4, '-A OUTPUT -m conntrack')).toBeLessThan(at(v4, '-A OUTPUT -p udp -m udp --dport 53 -j ACCEPT'));
  });
});

describe('nftables', () => {
  it('sostituisce solo la propria tabella e copre IPv6', () => {
    const t = ok().files.nft;
    expect(t).toContain('table inet rrfilter\ndelete table inet rrfilter\n');
    expect(t).not.toContain('flush ruleset');
    expect(t).toContain('type filter hook input priority filter; policy drop;');
    expect(at(t, 'ct state established,related accept')).toBeLessThan(at(t, 'tcp dport 22 ct state new accept'));
    expect(t).toContain('update @ssh4 { ip saddr limit rate over 12/minute burst 6 packets } drop');
    expect(t).toContain('update @ssh6 { ip6 saddr');
    expect(t).toContain('tcp dport { 80, 443 } accept comment "web"');
    expect(t).toContain('nd-neighbor-solicit');
  });

  it('TCP e UDP insieme, sorgente e inoltro bloccato', () => {
    const t = ok({ blockForward: true, sshLimit: false }, [rule({ proto: 'both', ports: '53', address: 'fd00::/8' })]).files.nft;
    expect(t).toContain('ip6 saddr fd00::/8 meta l4proto { tcp, udp } th dport 53 accept');
    expect(t).toContain('hook forward priority filter; policy drop;');
    expect(t).not.toContain('set ssh4');
  });
});

describe('errori e avvisi', () => {
  it('segnala la regola sbagliata', () => {
    expect(errors({ sshPort: '0', sshSource: 'x' })).toEqual(['sshPort:0', 'sshSource:0']);
    expect(errors({}, [rule({ ports: 'x' }), rule({ address: 'y' }), rule({ proto: 'any' }), rule({ proto: 'any', ports: '' })])).toEqual([
      'ports:1', 'address:2', 'portsNeedProto:3', 'empty:4',
    ]);
    expect(errors({}, Array.from({ length: MAX_RULES + 1 }, () => rule()))).toEqual(['tooMany:0']);
  });

  it('non lascia annullare il permesso SSH', () => {
    expect(errors({}, [rule({ action: 'deny', ports: '22' })])).toEqual(['sshBlocked:1']);
    expect(errors({ sshSource: '10.0.0.1' }, [rule({ action: 'reject', proto: 'both', ports: '22', address: '10.0.0.1/32' })])).toEqual(['sshBlocked:1']);
    // un «allow» uguale non va riscritto in ufw, o toglierebbe il limite ai tentativi
    expect(ok({}, [rule({ ports: '22' })]).files.ufw).not.toContain('ufw allow');
    expect(ok({}, [rule({ proto: 'both', ports: '22' })]).files.ufw).toContain('ufw allow in proto udp from any to any port 22');
  });

  it('avvisa di ciò che può chiudere fuori', () => {
    expect(ok().warnings).toEqual([]);
    expect(ok({ ssh: false }).warnings).toEqual(['noSsh']);
    expect(ok({ sshSource: '10.0.0.1', ufwReset: true, ping: false }).warnings).toEqual(['sshSource', 'reset', 'pingUfw']);
    expect(ok({}, [rule({ action: 'deny', ports: '1-1024' })]).warnings).toEqual(['sshShadow']);
    expect(ok({ inPolicy: 'allow', outPolicy: 'deny', blockForward: true }).warnings).toEqual(['outDeny', 'allowAll', 'forward']);
  });

  it('le regole passano dal link', () => {
    const r = rule({ comment: 'a|b', address: '10.0.0.0/8' });
    expect(decodeRule(encodeRule(r))).toEqual(r);
    for (const bad of ['', 'allow|in|tcp|80', 'x|in|tcp|80||', 'allow|in|icmp|||']) expect(decodeRule(bad)).toBeNull();
  });
});
