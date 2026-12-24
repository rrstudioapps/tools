// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di saml-decoder.
import { deflateRawSync } from 'node:zlib';

export default async function ({ shot, expectValue }) {
  await shot('saml-decoder.png', {
    width: 1280,
    dark: false,
    path: '/saml-decoder/',
    setup: async (page) => {
      // le scadenze dipendono dall'ora corrente: la si fissa
      await page.clock.setFixedTime(new Date('2026-12-07T10:00:00Z'));
      const ns = 'xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"';
      const request = `<samlp:AuthnRequest ${ns} ID="_req1" Version="2.0" IssueInstant="2026-12-07T09:59:00Z"><saml:Issuer>https://sp.example.com</saml:Issuer></samlp:AuthnRequest>`;
      const url = 'https://idp.example.com/sso?SAMLRequest=' + encodeURIComponent(deflateRawSync(Buffer.from(request)).toString('base64')) + '&RelayState=%2Fhome';
      await page.fill('#sam-in', url);
      await expectValue(page, '[data-testid=sam-type]', 'AuthnRequest', 'tipo');
      await expectValue(page, '[data-testid=sam-binding]', 'HTTP-Redirect (deflate e base64)', 'codifica');
      await expectValue(page, '[data-testid=sam-relay]', '/home', 'RelayState');
      await page.fill('#sam-in', 'non è base64!');
      await page.waitForSelector('[data-testid=sam-error]');
      const response =
        `<samlp:Response ${ns} ID="_resp1" Version="2.0" IssueInstant="2026-12-07T09:59:00Z" Destination="https://sp.example.com/acs" InResponseTo="_req1">` +
        '<saml:Issuer>https://idp.example.com</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>' +
        '<saml:Assertion ID="_a1" Version="2.0" IssueInstant="2026-12-07T09:59:00Z"><saml:Issuer>https://idp.example.com</saml:Issuer>' +
        '<saml:Subject><saml:NameID>mario.rossi@example.com</saml:NameID></saml:Subject>' +
        '<saml:Conditions NotBefore="2026-12-07T09:55:00Z" NotOnOrAfter="2026-12-07T10:05:00Z"><saml:AudienceRestriction><saml:Audience>https://sp.example.com</saml:Audience></saml:AudienceRestriction></saml:Conditions>' +
        '<saml:AttributeStatement><saml:Attribute Name="givenName"><saml:AttributeValue>Mario</saml:AttributeValue></saml:Attribute></saml:AttributeStatement></saml:Assertion></samlp:Response>';
      await page.fill('#sam-in', 'SAMLResponse=' + encodeURIComponent(Buffer.from(response).toString('base64')));
      await expectValue(page, '[data-testid=sam-type]', 'Response', 'tipo');
      await expectValue(page, '[data-testid=sam-f-status]', 'Success', 'stato');
      await expectValue(page, '[data-testid=sam-a-nameId]', 'mario.rossi@example.com', 'utente');
      await expectValue(page, '[data-testid=sam-audience]', 'https://sp.example.com', 'audience');
      const conditions = await page.getByTestId('sam-conditions').innerText();
      if (!conditions.includes('Valida adesso')) throw new Error('validità inattesa: ' + conditions);
      const warnings = await page.getByTestId('sam-warnings').innerText();
      if (!warnings.includes('nessuna firma')) throw new Error('avviso mancante: ' + warnings);
      await page.waitForTimeout(200);
    },
  });
}
