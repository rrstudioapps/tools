// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Controlli di `format`. Le espressioni sono senza quantificatori annidati ambigui: niente backtracking esplosivo.

function isDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= days[mo - 1];
}

function isTime(s: string): boolean {
  const m = /^(\d{2}):(\d{2}):(\d{2})(\.\d+)?(z|([+-])(\d{2}):(\d{2}))$/i.exec(s);
  if (!m) return false;
  const [h, min, sec, oh, om] = [m[1], m[2], m[3], m[7] ?? '0', m[8] ?? '0'].map(Number);
  if (h > 23 || min > 59 || sec > 60 || oh > 23 || om > 59) return false;
  if (sec < 60) return true;
  // il secondo intercalare esiste solo alle 23:59 UTC
  const utc = (h * 60 + min - (m[6] === '-' ? -1 : 1) * (oh * 60 + om) + 1440) % 1440;
  return utc === 1439;
}

function isDateTime(s: string): boolean {
  return /^[^t]{10}t/i.test(s) && isDate(s.slice(0, 10)) && isTime(s.slice(11));
}

function isDuration(s: string): boolean {
  if (/^P\d+W$/.test(s)) return true;
  const m = /^P(\d+Y(\d+M(\d+D)?)?|\d+M(\d+D)?|\d+D)?(T(\d+H(\d+M(\d+S)?)?|\d+M(\d+S)?|\d+S))?$/.exec(s);
  return !!m && s.length > 1;
}

function isIpv4(s: string): boolean {
  const parts = s.split('.');
  return parts.length === 4 && parts.every((p) => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255);
}

function isIpv6(s: string): boolean {
  if (s.length > 45) return false;
  let text = s;
  const v4 = /:(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (v4) {
    if (!isIpv4(v4[1])) return false;
    text = text.slice(0, -v4[1].length) + '0:0';
  }
  const halves = text.split('::');
  if (halves.length > 2) return false;
  const groups = halves.flatMap((h) => (h === '' ? [] : h.split(':')));
  if (!groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return false;
  return halves.length === 2 ? groups.length <= 7 : groups.length === 8;
}

function isHostname(s: string): boolean {
  const host = s.endsWith('.') ? s.slice(0, -1) : s;
  if (!host || host.length > 253) return false;
  return host.split('.').every((l) => /^[a-z0-9-]{1,63}$/i.test(l) && !l.startsWith('-') && !l.endsWith('-') && (l.slice(2, 4) !== '--' || /^xn--/i.test(l)));
}

function isEmail(s: string, international: boolean): boolean {
  const at = s.lastIndexOf('@');
  if (at < 1 || s.length > 254) return false;
  const local = s.slice(0, at);
  const domain = s.slice(at + 1);
  const atom = international ? /^[^\s"(),:;<>@[\\\]]+$/ : /^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/i;
  const quoted = local.length > 1 && /^"(?:[^"\\]|\\.)*"$/.test(local);
  if (!quoted && (!atom.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..'))) return false;
  if (domain.startsWith('[') && domain.endsWith(']')) {
    const ip = domain.slice(1, -1);
    return ip.startsWith('IPv6:') ? isIpv6(ip.slice(5)) : isIpv4(ip);
  }
  return international ? /^[^\s@.]+(\.[^\s@.]+)*$/.test(domain) : isHostname(domain);
}

function isUri(s: string, absolute: boolean, international: boolean): boolean {
  if (/[\s<>\\^`{|}"]/.test(s) || /%(?![0-9a-f]{2})/i.test(s)) return false;
  // eslint-disable-next-line no-control-regex
  if (!international && /[^\x00-\x7f]/.test(s)) return false;
  if ((s.match(/#/g)?.length ?? 0) > 1) return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  if (absolute && !scheme) return false;
  // senza schema, il primo segmento non può contenere i due punti
  if (!scheme && /^[^/?#]*:/.test(s)) return false;
  const authority = /^(?:[a-z][a-z0-9+.-]*:)?\/\/([^/?#]*)/i.exec(s);
  if (authority) {
    const host = authority[1].slice(authority[1].lastIndexOf('@') + 1);
    const userinfo = authority[1].slice(0, Math.max(0, authority[1].lastIndexOf('@')));
    if (/[@[\]]/.test(userinfo)) return false;
    if (host.startsWith('[')) return /^\[([^\]]+)\](:\d*)?$/.test(host) && (isIpv6(host.slice(1, host.indexOf(']'))) || /^\[v/i.test(host));
    if (!/^[^:[\]]*(:\d*)?$/.test(host)) return false;
  }
  return true;
}

const CHECKS: Record<string, (s: string) => boolean> = {
  'date-time': isDateTime,
  date: isDate,
  time: isTime,
  duration: isDuration,
  email: (s) => isEmail(s, false),
  'idn-email': (s) => isEmail(s, true),
  hostname: isHostname,
  ipv4: isIpv4,
  ipv6: isIpv6,
  uri: (s) => isUri(s, true, false),
  'uri-reference': (s) => isUri(s, false, false),
  iri: (s) => isUri(s, true, true),
  'iri-reference': (s) => isUri(s, false, true),
  'uri-template': (s) => /^(?:[^\s{}]|\{[+#./;?&=,!@|]?[\w%.,:*]+\})*$/.test(s),
  uuid: (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s),
  'json-pointer': (s) => /^(\/([^~/]|~[01])*)*$/.test(s),
  'relative-json-pointer': (s) => {
    const m = /^(0|[1-9]\d*)(#$|$|\/)/.exec(s);
    return !!m && (m[2] !== '/' || CHECKS['json-pointer'](s.slice(m[1].length)));
  },
  regex: (s) => {
    try {
      new RegExp(s, 'u');
      return true;
    } catch {
      return false;
    }
  },
};

export const KNOWN_FORMATS = new Set(Object.keys(CHECKS));

/** Un formato sconosciuto non boccia nulla (lo segnala lo strumento come avviso). */
export function isValidFormat(format: string, value: string): boolean {
  return Object.prototype.hasOwnProperty.call(CHECKS, format) ? CHECKS[format](value) : true;
}
