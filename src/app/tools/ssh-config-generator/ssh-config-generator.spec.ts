// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  NO_DEFAULTS, check, commandAlias, emptyBlock, generate, hostMatches, isDestination, isListen, parseConfig, splitLine, tokens, type Block,
} from './ssh-config-generator';

const host = (patch: Partial<Block>): Block => ({ ...emptyBlock(), patterns: 'web', ...patch });
const codes = (text: string) => check(parseConfig(text).blocks).map((i) => i.code);

describe('ssh: scrittura', () => {
  it('genera un blocco con inoltri e virgolette', () => {
    const block = host({
      hostName: '192.0.2.10', user: 'deploy', port: '2222', identityFile: '~/chiavi di lavoro/id', identitiesOnly: true, proxyJump: 'bastion',
      forwards: [{ type: 'LocalForward', listen: '5901', dest: 'localhost:5900' }, { type: 'DynamicForward', listen: '1080', dest: 'ignorata' }],
    });
    expect(generate([block])).toBe(
      'Host web\n    HostName 192.0.2.10\n    User deploy\n    Port 2222\n    IdentityFile "~/chiavi di lavoro/id"\n    IdentitiesOnly yes\n' +
        '    ProxyJump bastion\n    LocalForward 5901 localhost:5900\n    DynamicForward 1080\n',
    );
  });
  it('mette le impostazioni comuni in fondo e salta i blocchi vuoti', () => {
    expect(generate([emptyBlock()])).toBe('');
    const out = generate([host({ hostName: 'a' })], { ...NO_DEFAULTS, serverAliveInterval: '60', multiplex: true });
    expect(out.endsWith('Host *\n    ServerAliveInterval 60\n    ControlMaster auto\n    ControlPath ~/.ssh/cm-%C\n    ControlPersist 10m\n')).toBe(true);
  });
});

describe('ssh: lettura', () => {
  it('divide le righe come ssh_config', () => {
    expect(splitLine('Port=2222')).toMatchObject({ key: 'Port', value: '2222' });
    expect(splitLine('  User  =  bob # io')).toMatchObject({ value: 'bob', inline: true });
    expect(splitLine('IdentityFile "a # b"')).toMatchObject({ value: '"a # b"', inline: false });
    expect(splitLine('User "bob')).toMatchObject({ quoteError: true });
    expect(splitLine('???')).toBeNull();
    expect(tokens('"a b" c')).toEqual(['a b', 'c']);
  });
  it('riempie i campi e conserva il resto', () => {
    const { blocks } = parseConfig(
      'ServerAliveCountMax 3\n\n# server web\nhost web www\n  hostname example.com\n  Port 22\n  IdentityFile ~/.ssh/a\n  IdentityFile ~/.ssh/b\n' +
        '  LocalForward 8080 localhost:80\n  Compression yes\nMatch host *.lan user bob\n  Port 2200\n',
    );
    expect(blocks.map((b) => b.kind)).toEqual(['global', 'host', 'match']);
    expect(blocks[1]).toMatchObject({ patterns: 'web www', comment: '# server web', hostName: 'example.com', port: '22', identityFile: '~/.ssh/a' });
    expect(blocks[1].forwards).toEqual([{ type: 'LocalForward', listen: '8080', dest: 'localhost:80' }]);
    expect(blocks[1].extra).toBe('IdentityFile ~/.ssh/b\nCompression yes');
    expect(blocks[2]).toMatchObject({ patterns: 'host *.lan user bob', extra: 'Port 2200' });
  });
  it('non cambia l’ordine quando conta', () => {
    const a = parseConfig('Host a\n  User x # nota\n  User y\n').blocks[0];
    expect(a.user).toBe('');
    expect(a.extra).toBe('User x # nota\nUser y');
    const b = parseConfig('Host b\n  Include extra.conf\n  User y\n').blocks[0];
    expect(b.extra).toBe('Include extra.conf\nUser y');
  });
  it('riscrive senza perdere nulla', () => {
    const text = generate(parseConfig('# uno\nHost a # due\n  User x\n  # tre\n  SetEnv A=1\n').blocks);
    expect(text).toBe('# uno\n# due\nHost a\n    User x\n    # tre\n    SetEnv A=1\n');
    expect(generate(parseConfig(text).blocks)).toBe(text);
  });
  it('segnala il file troppo lungo', () => {
    expect(parseConfig('Host a\n'.repeat(101)).truncated).toBe(true);
    expect(parseConfig('Host a\n').truncated).toBe(false);
  });
});

describe('ssh: controllo', () => {
  it('riconosce i modelli di Host', () => {
    // esempio di PATTERNS in ssh_config(5)
    expect(hostMatches('!*.dialup.example.com *.example.com', 'a.dialup.example.com')).toBe(false);
    expect(hostMatches('!*.dialup.example.com *.example.com', 'www.example.com')).toBe(true);
    expect(hostMatches('192.168.0.?', '192.168.0.5')).toBe(true);
    expect(hostMatches('*.co.uk', 'a.com')).toBe(false);
  });
  it('controlla gli inoltri', () => {
    for (const v of ['8080', 'localhost:8080', '*:8080', '[::1]:8080', '/tmp/s.sock']) expect(isListen(v), v).toBe(true);
    for (const v of ['0', '70000', 'abc', 'a:b:80']) expect(isListen(v), v).toBe(false);
    expect(isListen('0', true)).toBe(true);
    expect(isDestination('[2001:db8::1]:80')).toBe(true);
    expect(isDestination('localhost')).toBe(false);
    expect(codes('Host a\n LocalForward 8080\n')).toContain('forward');
    expect(codes('Host a\n RemoteForward 8080\n')).not.toContain('forward');
    expect(codes('Host a\n LocalForward 80 h:80\n')).toContain('lowPort');
  });
  it('trova errori di sintassi e di valore', () => {
    expect(codes('Host a\n Port 99999\n')).toContain('port');
    expect(codes('Host a\n Prot 22\n')).toContain('unknown');
    expect(codes('Host a\n Protocol 2\n')).toContain('deprecated');
    expect(codes('Host a\n User\n')).toContain('noValue');
    expect(codes('Host a\n User "x\n')).toContain('quote');
    expect(codes('Host a\n -- boh\n')).toContain('syntax');
    expect(codes('Host a\n User x\n User y\n')).toContain('repeated');
    expect(codes('Host a\n User x\nHost a\n Port 1\n')).toContain('duplicate');
  });
  it('avvisa sui rischi e sull’ordine', () => {
    expect(codes('Host *\n ForwardAgent yes\n')).toContain('agentAll');
    expect(codes('Host a\n StrictHostKeyChecking no\n UserKnownHostsFile /dev/null\n')).toEqual(expect.arrayContaining(['noHostCheck', 'noKnownHosts']));
    expect(codes('Host *\n User x\nHost a\n User y\n')).toContain('shadowed');
    expect(codes('Host a\n User y\nHost *\n User x\n')).not.toContain('shadowed');
    expect(codes('Host a\n ProxyJump u@b:22\nHost b\n ProxyJump a\n')).toContain('jumpLoop');
    expect(codes('Host a\n ProxyJump b\nHost b\n HostName x\n')).not.toContain('jumpLoop');
  });
  it('non perde righe scritte a mano nel posto sbagliato', () => {
    expect(check([host({ extra: 'Host altro' })]).map((i) => i.code)).toContain('nested');
    expect(check([host({ forwards: [{ type: 'LocalForward', listen: '', dest: 'a:1' }] })]).map((i) => i.code)).toContain('forward');
    expect(generate([host({ identityFile: '"a b"' })])).toContain('IdentityFile "a b"\n');
  });
  it('chiede il nome e sceglie l’alias per i comandi', () => {
    expect(check([emptyBlock()])).toEqual([]);
    expect(check([host({ patterns: '', hostName: 'x' })]).map((i) => i.code)).toContain('noName');
    expect(commandAlias(host({ patterns: '*.lan nas' }))).toBe('nas');
    expect(commandAlias(host({ patterns: '-oProxyCommand=x' }))).toBe('');
  });
});
