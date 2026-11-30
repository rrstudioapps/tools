// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di config-to-appsettings.
const CONFIG = `<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <appSettings>
    <add key="SiteName" value="Demo" />
    <add key="PageSize" value="25" />
    <add key="Api:Url" value="https://api.example.com" />
  </appSettings>
  <connectionStrings>
    <add name="Main" connectionString="Server=.;Database=Demo;User Id=app;Password=s3cret;" providerName="System.Data.SqlClient" />
  </connectionStrings>
  <system.web><compilation debug="true" targetFramework="4.8" /></system.web>
  <system.webServer>
    <rewrite />
    <cors enabled="true" failUnlistedOrigins="true">
      <add origin="http://localhost:4200" allowCredentials="true" />
    </cors>
  </system.webServer>
  <system.net>
    <mailSettings>
      <smtp deliveryMethod="Network" from="noreply@example.com">
        <network host="smtp.example.com" port="587" userName="mailer" password="mail-s3cret" defaultCredentials="false" />
      </smtp>
    </mailSettings>
  </system.net>
  <system.serviceModel />
</configuration>`;

export default async function ({ shot }) {
  await shot('config-to-appsettings.png', {
    width: 1280,
    dark: false,
    path: '/config-to-appsettings/',
    setup: async (page) => {
      const out = () => page.locator('[data-testid=cfa-out]').inputValue();
      const converted = () => page.waitForFunction(() => /"PageSize": 25/.test(document.querySelector('[data-testid=cfa-out]')?.value ?? ''), null, { timeout: 5000 });
      await page.fill('#cfa-in', CONFIG);
      await converted().catch(() => { throw new Error('conversione non comparsa'); });
      const json = JSON.parse(await out());
      if (json.Api?.Url !== 'https://api.example.com' || String(json.ConnectionStrings?.Main).includes('providerName')) throw new Error('JSON inatteso: ' + JSON.stringify(json));
      if (json.Cors?.Origins?.[0]?.Origin !== 'http://localhost:4200' || json.Cors?.Origins?.[0]?.AllowCredentials !== true) throw new Error('CORS inatteso: ' + JSON.stringify(json.Cors));
      if (json.Smtp?.Host !== 'smtp.example.com' || json.Smtp?.Port !== 587 || json.Smtp?.DefaultCredentials !== false) throw new Error('SMTP inatteso: ' + JSON.stringify(json.Smtp));
      const manual = await page.getByTestId('cfa-manual').innerText();
      if (!/system\.web>/.test(manual) || !/system\.serviceModel/.test(manual) || !/system\.webServer/.test(manual)) throw new Error('sezioni da migrare non elencate: ' + manual);
      const warn = await page.getByTestId('cfa-warnings').innerText();
      if (!/password/.test(warn) || !/Main/.test(warn)) throw new Error('segreti non segnalati: ' + warn);
      // maschera: le password spariscono dal JSON
      const mask = page.locator('label.check', { hasText: 'Maschera password' }).locator('input');
      await mask.click();
      await page.waitForFunction(() => /\*\*\*/.test(document.querySelector('[data-testid=cfa-out]')?.value ?? ''), null, { timeout: 5000 }).catch(() => { throw new Error('maschera non applicata'); });
      if (/s3cret/.test(await out())) throw new Error('password ancora presenti dopo la maschera');
      await mask.click();
      // un frammento da solo (connections.config) si converte; un file non di configurazione dà un errore chiaro
      await page.fill('#cfa-in', '<connectionStrings><add name="Db" connectionString="Data Source=x.db" /></connectionStrings>');
      await page.waitForFunction(() => /"Db": "Data Source=x.db"/.test(document.querySelector('[data-testid=cfa-out]')?.value ?? ''), null, { timeout: 5000 }).catch(() => { throw new Error('frammento connections.config non convertito'); });
      await page.fill('#cfa-in', '<settings/>');
      await page.getByTestId('cfa-error').waitFor({ timeout: 5000 });
      await page.fill('#cfa-in', CONFIG);
      await converted();
      await page.waitForTimeout(200);
    },
  });
}
