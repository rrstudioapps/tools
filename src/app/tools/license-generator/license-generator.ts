// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Testi di licenza. Le licenze brevi sono riportate per intero con il testo di riferimento SPDX/OSI (sempre in inglese);
 * per Apache, MPL, GPL e AGPL si genera l'avviso da mettere nei file e si rimanda al testo completo.
 */
export const LICENSE_IDS = [
  'MIT', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', '0BSD', 'Unlicense', 'Zlib', 'Apache-2.0', 'MPL-2.0', 'GPL-3.0', 'AGPL-3.0',
] as const;
export type LicenseId = (typeof LICENSE_IDS)[number];

export type Kind = 'public' | 'permissive' | 'weak' | 'strong' | 'network';
export interface LicenseInfo {
  kind: Kind;
  /** `full`: testo completo; `notice`: solo avviso per i file. */
  output: 'full' | 'notice';
  /** Se il testo contiene anno e titolare. */
  holder: boolean;
  /** Obbligo di conservare l'avviso: sempre, solo nei sorgenti, mai. */
  keepNotice: 'yes' | 'source' | 'no';
  patent: boolean;
  url: string;
}

const spdx = (id: string): string => `https://spdx.org/licenses/${id}.html`;

export const LICENSES: Record<LicenseId, LicenseInfo> = {
  MIT: { kind: 'permissive', output: 'full', holder: true, keepNotice: 'yes', patent: false, url: spdx('MIT') },
  'BSD-2-Clause': { kind: 'permissive', output: 'full', holder: true, keepNotice: 'yes', patent: false, url: spdx('BSD-2-Clause') },
  'BSD-3-Clause': { kind: 'permissive', output: 'full', holder: true, keepNotice: 'yes', patent: false, url: spdx('BSD-3-Clause') },
  ISC: { kind: 'permissive', output: 'full', holder: true, keepNotice: 'yes', patent: false, url: spdx('ISC') },
  '0BSD': { kind: 'permissive', output: 'full', holder: true, keepNotice: 'no', patent: false, url: spdx('0BSD') },
  Unlicense: { kind: 'public', output: 'full', holder: false, keepNotice: 'no', patent: false, url: 'https://unlicense.org/' },
  Zlib: { kind: 'permissive', output: 'full', holder: true, keepNotice: 'source', patent: false, url: spdx('Zlib') },
  'Apache-2.0': { kind: 'permissive', output: 'notice', holder: true, keepNotice: 'yes', patent: true, url: 'https://www.apache.org/licenses/LICENSE-2.0' },
  'MPL-2.0': { kind: 'weak', output: 'notice', holder: true, keepNotice: 'yes', patent: true, url: 'https://www.mozilla.org/MPL/2.0/' },
  'GPL-3.0': { kind: 'strong', output: 'notice', holder: true, keepNotice: 'yes', patent: true, url: 'https://www.gnu.org/licenses/gpl-3.0.html' },
  'AGPL-3.0': { kind: 'network', output: 'notice', holder: true, keepNotice: 'yes', patent: true, url: 'https://www.gnu.org/licenses/agpl-3.0.html' },
};

export interface LicenseFields {
  year: string;
  holder: string;
  /** Nome e breve descrizione del programma (solo avvisi GPL/AGPL). */
  project: string;
  /** GPL/AGPL: «versione 3 o successiva» invece di «solo versione 3». */
  orLater: boolean;
}

export const isGnu = (id: LicenseId): boolean => id === 'GPL-3.0' || id === 'AGPL-3.0';

/** Identificatore SPDX esatto (le GNU distinguono «only» e «or-later»). */
export function spdxId(id: LicenseId, orLater: boolean): string {
  return isGnu(id) ? `${id}-${orLater ? 'or-later' : 'only'}` : id;
}

/** Anno valido: «2026», «2020-2026» (crescente) oppure più valori separati da virgola. Vuoto = non ancora scritto. */
export function validYear(text: string): boolean {
  const t = text.trim();
  if (t === '') return true;
  return t.split(',').every((part) => {
    const m = /^(\d{4})(?:\s*[-–]\s*(\d{4}))?$/.exec(part.trim());
    return !!m && (m[2] === undefined || Number(m[2]) >= Number(m[1]));
  });
}

/** Anno e nome su una riga sola; dove mancano resta il segnaposto in inglese. */
function filled(f: LicenseFields): { year: string; holder: string } {
  const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();
  return { year: oneLine(f.year) || '<year>', holder: oneLine(f.holder) || '<copyright holder>' };
}

const WARRANTY_BSD = `THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`;

const BSD_HEAD = `Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.`;

function gnuNotice(affero: boolean, f: LicenseFields): string {
  const { year, holder } = filled(f);
  const name = affero ? 'GNU Affero General Public License' : 'GNU General Public License';
  const version = f.orLater
    ? `the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.`
    : 'the Free Software Foundation, version 3 of the License.';
  const project = f.project.replace(/\s+/g, ' ').trim() || "<one line to give the program's name and a brief idea of what it does>";
  return `${project}
Copyright (C) ${year}  ${holder}

This program is free software: you can redistribute it and/or modify
it under the terms of the ${name} as published by
${version}

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
${name} for more details.

You should have received a copy of the ${name}
along with this program.  If not, see <https://www.gnu.org/licenses/>.`;
}

/** Testo da mettere nel file LICENSE (licenze brevi) o in cima ai sorgenti (avvisi). Termina con un a capo. */
export function licenseText(id: LicenseId, f: LicenseFields): string {
  return `${body(id, f)}\n`;
}

function body(id: LicenseId, f: LicenseFields): string {
  const { year, holder } = filled(f);
  switch (id) {
    case 'MIT':
      return `MIT License

Copyright (c) ${year} ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`;
    case 'BSD-2-Clause':
      return `BSD 2-Clause License

Copyright (c) ${year}, ${holder}

${BSD_HEAD}

${WARRANTY_BSD}`;
    case 'BSD-3-Clause':
      return `BSD 3-Clause License

Copyright (c) ${year}, ${holder}

${BSD_HEAD}

3. Neither the name of the copyright holder nor the names of its
   contributors may be used to endorse or promote products derived from
   this software without specific prior written permission.

${WARRANTY_BSD}`;
    case 'ISC':
      return `ISC License

Copyright (c) ${year} ${holder}

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.`;
    case '0BSD':
      return `BSD Zero Clause License

Copyright (C) ${year} by ${holder}

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.`;
    case 'Unlicense':
      return `This is free and unencumbered software released into the public domain.

Anyone is free to copy, modify, publish, use, compile, sell, or
distribute this software, either in source code form or as a compiled
binary, for any purpose, commercial or non-commercial, and by any
means.

In jurisdictions that recognize copyright laws, the author or authors
of this software dedicate any and all copyright interest in the
software to the public domain. We make this dedication for the benefit
of the public at large and to the detriment of our heirs and
successors. We intend this dedication to be an overt act of
relinquishment in perpetuity of all present and future rights to this
software under copyright law.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
IN NO EVENT SHALL THE AUTHORS BE LIABLE FOR ANY CLAIM, DAMAGES OR
OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.

For more information, please refer to <https://unlicense.org>`;
    case 'Zlib':
      return `zlib License

Copyright (C) ${year} ${holder}

This software is provided 'as-is', without any express or implied
warranty.  In no event will the authors be held liable for any damages
arising from the use of this software.

Permission is granted to anyone to use this software for any purpose,
including commercial applications, and to alter it and redistribute it
freely, subject to the following restrictions:

1. The origin of this software must not be misrepresented; you must not
   claim that you wrote the original software. If you use this software
   in a product, an acknowledgment in the product documentation would be
   appreciated but is not required.
2. Altered source versions must be plainly marked as such, and must not be
   misrepresented as being the original software.
3. This notice may not be removed or altered from any source distribution.`;
    case 'Apache-2.0':
      return `Copyright ${year} ${holder}

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.`;
    case 'MPL-2.0':
      return `Copyright (c) ${year} ${holder}

This Source Code Form is subject to the terms of the Mozilla Public
License, v. 2.0. If a copy of the MPL was not distributed with this
file, You can obtain one at http://mozilla.org/MPL/2.0/.`;
    case 'GPL-3.0':
      return gnuNotice(false, f);
    case 'AGPL-3.0':
      return gnuNotice(true, f);
  }
}

/** Nome del file da scaricare: `LICENSE` per i testi completi, `NOTICE.txt` per gli avvisi. */
export function downloadName(id: LicenseId): string {
  return LICENSES[id].output === 'full' ? 'LICENSE' : 'NOTICE.txt';
}
