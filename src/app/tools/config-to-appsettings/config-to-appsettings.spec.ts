// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_OPTIONS, MASK, convertConfig } from './config-to-appsettings';
import type { ConfigOptions } from './config-to-appsettings';

const wrap = (body: string): string => `<?xml version="1.0" encoding="utf-8"?>\n<configuration>\n${body}\n</configuration>`;
const run = (body: string, o: Partial<ConfigOptions> = {}) => {
  const r = convertConfig(wrap(body), { ...DEFAULT_OPTIONS, ...o });
  if (!r.ok) throw new Error('conversione fallita: ' + r.error.code);
  return { ...r, data: JSON.parse(r.text) as Record<string, unknown> };
};

describe('appSettings', () => {
  it('chiavi semplici, con numeri e booleani riconosciuti', () => {
    const r = run('<appSettings><add key="Name" value="demo"/><add key="Retries" value="3"/><add key="Debug" value="true"/><add key="Version" value="1.0"/><add key="Zip" value="007"/></appSettings>');
    expect(r.data).toEqual({ Name: 'demo', Retries: 3, Debug: true, Version: '1.0', Zip: '007' });
    expect(r.stats.appSettings).toBe(5);
  });
  it('senza conversione dei tipi restano tutte stringhe', () => {
    expect(run('<appSettings><add key="N" value="3"/></appSettings>', { infer: false }).data).toEqual({ N: '3' });
  });
  it('i due punti creano oggetti annidati; con «nessuno» la chiave resta intera', () => {
    const xml = '<appSettings><add key="Mail:Host" value="smtp"/><add key="Mail:Port" value="25"/></appSettings>';
    expect(run(xml).data).toEqual({ Mail: { Host: 'smtp', Port: 25 } });
    expect(run(xml, { nest: 'none' }).data).toEqual({ 'Mail:Host': 'smtp', 'Mail:Port': 25 });
  });
  it('il punto come separatore', () => {
    expect(run('<appSettings><add key="a.b" value="x"/></appSettings>', { nest: 'dot' }).data).toEqual({ a: { b: 'x' } });
  });
  it('«AppSettings» come sezione', () => {
    expect(run('<appSettings><add key="A" value="1"/></appSettings>', { wrap: 'section' }).data).toEqual({ AppSettings: { A: 1 } });
  });
  it('chiave duplicata: vince l\'ultima e c\'è un avviso', () => {
    const r = run('<appSettings><add key="A" value="1"/><add key="A" value="2"/></appSettings>');
    expect(r.data).toEqual({ A: 2 });
    expect(r.warnings).toContainEqual({ code: 'duplicate', key: 'A' });
  });
  it('conflitto fra valore e oggetto: avviso, nessuna perdita silenziosa', () => {
    const r = run('<appSettings><add key="A" value="1"/><add key="A:B" value="2"/></appSettings>');
    expect(r.data).toEqual({ A: 1 });
    expect(r.warnings).toContainEqual({ code: 'conflict', key: 'A:B' });
  });
  it('entità XML decodificate, voci senza chiave saltate, remove e clear segnalati', () => {
    const r = run('<appSettings><clear/><add key="U" value="a&amp;b &lt;x&gt;"/><add value="senza"/></appSettings>');
    expect(r.data).toEqual({ U: 'a&b <x>' });
    expect(r.warnings).toContainEqual({ code: 'skipped', n: 1 });
    expect(r.warnings).toContainEqual({ code: 'removeClear', section: 'appSettings' });
  });
  it('attributo file: avviso', () => {
    const r = run('<appSettings file="extra.config"><add key="A" value="x"/></appSettings>');
    expect(r.warnings).toContainEqual({ code: 'external', attr: 'file', section: 'appSettings' });
  });
  it('un nome come __proto__ non inquina gli oggetti', () => {
    const r = run('<appSettings><add key="__proto__:polluted" value="yes"/></appSettings>');
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(Object.keys(r.data)).toEqual(['__proto__']);
  });
});

describe('connectionStrings', () => {
  const xml =
    '<connectionStrings><add name="Main" connectionString="Server=.;Database=D;User Id=sa;Password=Pa55w0rd;" providerName="System.Data.SqlClient"/><add name="Db:Two" connectionString="Data Source=x.db"/></connectionStrings>';
  it('vanno in ConnectionStrings con il nome intero, senza providerName e senza conversione dei tipi', () => {
    const r = run(xml);
    expect(r.data).toEqual({ ConnectionStrings: { Main: 'Server=.;Database=D;User Id=sa;Password=Pa55w0rd;', 'Db:Two': 'Data Source=x.db' } });
    expect(r.stats.connectionStrings).toBe(2);
  });
  it('le password sono segnalate e, a richiesta, mascherate', () => {
    const plain = run(xml);
    expect(plain.warnings).toContainEqual({ code: 'secret', n: 1, names: 'Main' });
    const masked = run(xml, { maskSecrets: true });
    expect((masked.data['ConnectionStrings'] as Record<string, string>)['Main']).toContain('Password=' + MASK);
    expect((masked.data['ConnectionStrings'] as Record<string, string>)['Main']).not.toContain('Pa55w0rd');
  });
});

describe('password tra virgolette', () => {
  it('il punto e virgola dentro le virgolette non spezza il valore', () => {
    const r = run('<connectionStrings><add name="A" connectionString="Server=x;Password=&quot;p;w0rd&quot;;Pooling=true"/></connectionStrings>', { maskSecrets: true });
    expect((r.data['ConnectionStrings'] as Record<string, string>)['A']).toBe('Server=x;Password=***;Pooling=true');
  });
});

describe('maschera dei segreti in appSettings', () => {
  it('chiavi come ApiKey o Password', () => {
    const r = run('<appSettings><add key="ApiKey" value="abc"/><add key="Title" value="x"/></appSettings>', { maskSecrets: true });
    expect(r.data).toEqual({ ApiKey: MASK, Title: 'x' });
    expect(r.warnings).toContainEqual({ code: 'secret', n: 1, names: 'ApiKey' });
  });
  it('i flag come defaultCredentials o tokenLifetime non sono segreti', () => {
    const r = run('<appSettings><add key="defaultCredentials" value="false"/><add key="TokenLifetime" value="60"/><add key="AuthToken" value="x"/></appSettings>', { maskSecrets: true });
    expect(r.data).toEqual({ defaultCredentials: false, TokenLifetime: 60, AuthToken: MASK });
  });
  it('«Passenger» non è un segreto', () => {
    expect(run('<appSettings><add key="PassengerCount" value="4"/></appSettings>', { maskSecrets: true }).data).toEqual({ PassengerCount: 4 });
  });
});

describe('applicationSettings', () => {
  it('gruppo → impostazioni per nome', () => {
    const r = run(
      '<applicationSettings><My.App.Properties.Settings><setting name="Url" serializeAs="String"><value>http://x</value></setting><setting name="Max" serializeAs="String"><value> 10 </value></setting></My.App.Properties.Settings></applicationSettings>',
    );
    expect(r.data).toEqual({ ApplicationSettings: { Settings: { Url: 'http://x', Max: 10 } } });
    expect(r.stats.settings).toBe(2);
  });
});

describe('sezioni personalizzate e da migrare a mano', () => {
  const body =
    '<configSections><section name="mail" type="X.MailSection, X"/><section name="entityFramework" type="E"/></configSections>' +
    '<mail enabled="true" host="smtp"><servers><add name="a" value="1"/><add name="b" port="25" tls="true"/></servers></mail>' +
    '<entityFramework><providers/></entityFramework><startup><supportedRuntime version="v4.0"/></startup><system.serviceModel/><weird/>';
  it('le personalizzate si convertono in modo generico', () => {
    const r = run(body);
    expect(r.data).toEqual({ mail: { enabled: true, host: 'smtp', servers: { a: 1, b: { port: 25, tls: true } } } });
    expect(r.stats.custom).toBe(1);
  });
  it('le sezioni del framework e le sconosciute si elencano con un suggerimento', () => {
    const r = run(body);
    expect(r.manual).toEqual([
      { name: 'entityFramework', hint: 'ef' },
      { name: 'startup', hint: 'startup' },
      { name: 'system.serviceModel', hint: 'wcf' },
      { name: 'weird', hint: 'generic' },
    ]);
  });
  it('con la conversione delle personalizzate spenta finiscono nell\'elenco', () => {
    const r = run(body, { custom: false });
    expect(r.manual).toContainEqual({ name: 'mail', hint: 'custom' });
    expect(r.data).toEqual({});
  });
});

describe('file con un solo frammento', () => {
  const conv = (xml: string, o: Partial<ConfigOptions> = {}) => {
    const r = convertConfig(xml, { ...DEFAULT_OPTIONS, ...o });
    if (!r.ok) throw new Error('conversione fallita: ' + r.error.code);
    return { ...r, data: JSON.parse(r.text) as Record<string, unknown> };
  };
  it('connections.config (radice connectionStrings)', () => {
    const r = conv('<connectionStrings><add name="Main" connectionString="Server=.;Database=D;" providerName="x"/></connectionStrings>');
    expect(r.data).toEqual({ ConnectionStrings: { Main: 'Server=.;Database=D;' } });
  });
  it('appSettings.config (radice appSettings)', () => {
    expect(conv('<appSettings><add key="A" value="1"/></appSettings>').data).toEqual({ A: 1 });
  });
  it('cors e smtp da soli', () => {
    expect(conv('<cors enabled="true"><add origin="*"/></cors>').data).toEqual({ Cors: { Enabled: true, Origins: [{ Origin: '*' }] } });
    expect(conv('<smtp from="a@b.it"><network host="h"/></smtp>').data).toEqual({ Smtp: { From: 'a@b.it', Host: 'h' } });
  });
});

describe('CORS di IIS', () => {
  const cors =
    '<system.webServer><cors enabled="true" failUnlistedOrigins="true">' +
    '<add origin="http://localhost:4200" allowCredentials="true" maxAge="3600">' +
    '<allowHeaders allowAnyHeader="false"><add header="Content-Type"/><add header="Authorization"/></allowHeaders>' +
    '<allowMethods><add method="GET"/><add method="POST"/></allowMethods>' +
    '<exposeHeaders><add header="X-Total"/></exposeHeaders></add>' +
    '<add origin="https://app.example.com"/></cors></system.webServer>';
  it('attributi, origini, header e metodi', () => {
    const r = run(cors);
    expect(r.data).toEqual({
      Cors: {
        Enabled: true,
        FailUnlistedOrigins: true,
        Origins: [
          {
            Origin: 'http://localhost:4200',
            AllowCredentials: true,
            MaxAge: 3600,
            AllowAnyHeader: false,
            AllowedHeaders: ['Content-Type', 'Authorization'],
            AllowedMethods: ['GET', 'POST'],
            ExposedHeaders: ['X-Total'],
          },
          { Origin: 'https://app.example.com' },
        ],
      },
    });
    expect(r.stats.cors).toBe(2);
    expect(r.manual).toEqual([]);
  });
  it('il resto di system.webServer resta da migrare a mano', () => {
    const r = run('<system.webServer><rewrite/><cors enabled="true"/></system.webServer>');
    expect(r.manual).toEqual([{ name: 'system.webServer', hint: 'iis' }]);
    expect(r.data).toEqual({ Cors: { Enabled: true, Origins: [] } });
  });
  it('senza conversione dei tipi restano stringhe, ma l\'origine è sempre testo', () => {
    const r = run('<cors enabled="true"><add origin="8080"/></cors>'.replace(/^/, '<system.webServer>').concat('</system.webServer>'), { infer: false });
    expect(r.data).toEqual({ Cors: { Enabled: 'true', Origins: [{ Origin: '8080' }] } });
  });
  it('remove e clear segnalati', () => {
    const r = run('<system.webServer><cors><clear/><add origin="*"/></cors></system.webServer>');
    expect(r.warnings).toContainEqual({ code: 'removeClear', section: 'cors' });
  });
});

describe('posta (system.net/mailSettings)', () => {
  const mail =
    '<system.net><mailSettings><smtp deliveryMethod="Network" from="noreply@example.com">' +
    '<network host="smtp.example.com" port="587" userName="mailer" password="s3cret" enableSsl="true" defaultCredentials="false"/>' +
    '</smtp></mailSettings></system.net>';
  it('smtp e network si appiattiscono in Smtp', () => {
    const r = run(mail);
    expect(r.data).toEqual({
      Smtp: {
        DeliveryMethod: 'Network',
        From: 'noreply@example.com',
        Host: 'smtp.example.com',
        Port: 587,
        UserName: 'mailer',
        Password: 's3cret',
        EnableSsl: true,
        DefaultCredentials: false,
      },
    });
    expect(r.stats.mail).toBe(1);
    expect(r.manual).toEqual([]);
    expect(r.warnings).toContainEqual({ code: 'secret', n: 1, names: 'password' });
  });
  it('la password si maschera a richiesta', () => {
    const smtp = (run(mail, { maskSecrets: true }).data['Smtp'] ?? {}) as Record<string, unknown>;
    expect(smtp['Password']).toBe(MASK);
  });
  it('cartella di ritiro', () => {
    const r = run('<system.net><mailSettings><smtp deliveryMethod="SpecifiedPickupDirectory"><specifiedPickupDirectory pickupDirectoryLocation="C:\\mail"/></smtp></mailSettings></system.net>');
    expect(r.data).toEqual({ Smtp: { DeliveryMethod: 'SpecifiedPickupDirectory', PickupDirectoryLocation: 'C:\\mail' } });
  });
  it('il resto di system.net resta da migrare a mano', () => {
    const r = run('<system.net><defaultProxy/><mailSettings><smtp from="a@b.it"/></mailSettings></system.net>');
    expect(r.manual).toEqual([{ name: 'system.net', hint: 'net' }]);
  });
  it('si unisce a un\'impostazione Smtp già presente in appSettings', () => {
    const r = run('<appSettings><add key="Smtp:Host" value="a"/></appSettings>' + '<system.net><mailSettings><smtp from="x@y.it"><network host="b"/></smtp></mailSettings></system.net>');
    expect(r.data).toEqual({ Smtp: { Host: 'b', From: 'x@y.it' } });
    expect(r.warnings).toContainEqual({ code: 'duplicate', key: 'Smtp:Host' });
  });
  it('un location resta da migrare a mano', () => {
    expect(run('<location path="api"><system.webServer/></location>').manual).toEqual([{ name: 'location', hint: 'location' }]);
  });
});

describe('errori e casi limite', () => {
  it('XML non valido', () => {
    const r = convertConfig('<configuration><appSettings></configuration>', DEFAULT_OPTIONS);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('xml');
  });
  it('una radice diversa da «configuration» è rifiutata', () => {
    const r = convertConfig('<settings/>', DEFAULT_OPTIONS);
    expect(r).toEqual({ ok: false, error: { code: 'notConfig', name: 'settings' } });
  });
  it('un file vuoto di configurazione dà un oggetto vuoto', () => {
    expect(run('').text).toBe('{}');
  });
  it('trasformazioni xdt: avviso', () => {
    const r = run('<appSettings xdt:Transform="Replace" xmlns:xdt="http://schemas.microsoft.com/XML-Document-Transform"/>');
    expect(r.warnings).toContainEqual({ code: 'transform' });
  });
  it('una riga sola con rientro 0', () => {
    expect(run('<appSettings><add key="A" value="x"/></appSettings>', { indent: 0 }).text).toBe('{"A":"x"}');
  });
});
