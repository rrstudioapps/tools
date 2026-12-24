// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { LICENSE_IDS, LICENSES, downloadName, licenseText, spdxId, validYear, type LicenseFields } from './license-generator';

const FIELDS: LicenseFields = { year: '2026', holder: 'Ada Lovelace', project: 'demo - a test', orLater: true };
const flat = (s: string): string => s.replace(/\s+/g, ' ');

describe('license-generator', () => {
  it('MIT: intestazione e frasi del testo SPDX', () => {
    const t = licenseText('MIT', FIELDS);
    expect(t.startsWith('MIT License\n\nCopyright (c) 2026 Ada Lovelace\n\nPermission is hereby granted, free of charge,')).toBe(true);
    expect(flat(t)).toContain('including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies');
    expect(t.endsWith('SOFTWARE.\n')).toBe(true);
  });

  it('BSD: tre clausole solo nella 3', () => {
    expect(licenseText('BSD-2-Clause', FIELDS)).not.toContain('Neither the name');
    expect(licenseText('BSD-3-Clause', FIELDS)).toContain('3. Neither the name of the copyright holder');
  });

  it('ISC e 0BSD differiscono per la condizione sull’avviso', () => {
    expect(flat(licenseText('ISC', FIELDS))).toContain('provided that the above copyright notice');
    expect(flat(licenseText('0BSD', FIELDS))).toContain('with or without fee is hereby granted. THE SOFTWARE');
  });

  it('avvisi Apache, MPL e GNU', () => {
    expect(licenseText('Apache-2.0', FIELDS)).toContain('Copyright 2026 Ada Lovelace\n\nLicensed under the Apache License, Version 2.0');
    expect(licenseText('MPL-2.0', FIELDS)).toContain('This Source Code Form is subject to the terms of the Mozilla Public');
    expect(flat(licenseText('GPL-3.0', FIELDS))).toContain('either version 3 of the License, or (at your option) any later version.');
    const only = flat(licenseText('AGPL-3.0', { ...FIELDS, orLater: false }));
    expect(only).toContain('GNU Affero General Public License as published by the Free Software Foundation, version 3 of the License.');
    expect(only).not.toContain('any later version');
    expect(only.startsWith('demo - a test Copyright (C) 2026 Ada Lovelace')).toBe(true);
  });

  it('segnaposto quando mancano i dati, a capo nel nome ripuliti', () => {
    const t = licenseText('MIT', { year: ' ', holder: '', project: '', orLater: true });
    expect(t).toContain('Copyright (c) <year> <copyright holder>');
    expect(licenseText('MIT', { ...FIELDS, holder: 'Ada\n  Lovelace' })).toContain('2026 Ada Lovelace');
    expect(licenseText('GPL-3.0', { ...FIELDS, project: '' })).toContain("<one line to give the program's name");
  });

  it('il nome del titolare compare dove previsto', () => {
    for (const id of LICENSE_IDS) expect(licenseText(id, FIELDS).includes('Ada Lovelace')).toBe(LICENSES[id].holder);
  });

  it('identificatori SPDX e nomi dei file', () => {
    expect(spdxId('GPL-3.0', true)).toBe('GPL-3.0-or-later');
    expect(spdxId('AGPL-3.0', false)).toBe('AGPL-3.0-only');
    expect(spdxId('MIT', true)).toBe('MIT');
    expect(downloadName('MIT')).toBe('LICENSE');
    expect(downloadName('MPL-2.0')).toBe('NOTICE.txt');
  });

  it('anno', () => {
    for (const ok of ['', '2026', '2020-2026', '2020, 2022-2024', '2020 – 2021']) expect(validYear(ok), ok).toBe(true);
    for (const bad of ['26', '2026-2020', 'duemila', '2020,', '2020-']) expect(validYear(bad), bad).toBe(false);
  });
});
