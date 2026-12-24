// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { EDR_DICTIONARIES } from './email-dns-records.i18n';
import { SHARE_SCHEMA } from './email-dns-records.share';
import {
  MAX_INPUT, MAX_KEY, POLICIES, SPF_MAX_LOOKUPS, buildDkim, buildDmarc, buildSpf, checkDkim, checkDmarc, checkSpf, cleanDomain,
  extractRecords, parsePublicKey, splitStrings, zoneLine, type Alignment, type ExternalRecord, type Issue, type Policy, type SpfInput,
} from './email-dns-records';

type Kind = 'spf' | 'dkim' | 'dmarc';
type Action = 'make' | 'check';

interface Outcome {
  issues: Issue[];
  /** Nome e valore del record generato (vuoti nel controllo o con errori). */
  name: string;
  value: string;
  /** Record letto dal testo incollato. */
  record: string;
  lookups: number | null;
  external: ExternalRecord[];
}

const NOTHING: Outcome = { issues: [], name: '', value: '', record: '', lookups: null, external: [] };

@Component({
  selector: 'app-email-dns-records',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './email-dns-records.page.html',
  styleUrl: './email-dns-records.page.scss',
})
export class EmailDnsRecordsPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxInput = MAX_INPUT;
  protected readonly maxKey = MAX_KEY;
  protected readonly maxLookups = SPF_MAX_LOOKUPS;
  protected readonly policies = POLICIES;

  protected readonly kind = signal<Kind>('spf');
  protected readonly action = signal<Action>('make');
  protected readonly domain = signal('example.com');
  protected readonly text = signal('');

  protected readonly mx = signal(true);
  protected readonly a = signal(false);
  protected readonly ip4 = signal('');
  protected readonly ip6 = signal('');
  protected readonly include = signal('');
  protected readonly all = signal<SpfInput['all']>('~all');

  protected readonly selector = signal('mail');
  protected readonly key = signal('');
  protected readonly testing = signal(false);
  protected readonly strict = signal(false);

  protected readonly p = signal<Policy>('none');
  protected readonly sp = signal<Policy | ''>('');
  protected readonly rua = signal('');
  protected readonly ruf = signal('');
  protected readonly adkim = signal<Alignment>('r');
  protected readonly aspf = signal<Alignment>('r');

  protected readonly kinds: SegmentOption<Kind>[] = [
    { value: 'spf', label: 'SPF' },
    { value: 'dkim', label: 'DKIM' },
    { value: 'dmarc', label: 'DMARC' },
  ];
  protected readonly actions = computed<SegmentOption<Action>[]>(() => [
    { value: 'make', label: this.i18n.t('edr.action.make') },
    { value: 'check', label: this.i18n.t('edr.action.check') },
  ]);
  protected readonly spfLists = [
    { id: 'edr-ip4', label: 'edr.ip4', error: 'spf.ip4', ph: '192.0.2.10, 198.51.100.0/24', value: this.ip4 },
    { id: 'edr-ip6', label: 'edr.ip6', error: 'spf.ip6', ph: '2001:db8::/48', value: this.ip6 },
    { id: 'edr-include', label: 'edr.include', error: 'spf.include', ph: '_spf.example.org', value: this.include },
  ] as const;

  protected readonly outcome = computed<Outcome>(() => (this.action() === 'check' ? this.check() : this.make()));
  protected readonly strings = computed(() => splitStrings(this.outcome().value).length);
  protected readonly zone = computed(() => {
    const o = this.outcome();
    return o.value ? zoneLine(o.name, o.value) : '';
  });
  protected readonly invalid = computed(() => this.outcome().issues.some((i) => i.level === 'error'));

  /** Un errore con uno di questi codici (o prefissi): serve a marcare il campo che l'ha causato. */
  protected has(...prefixes: string[]): boolean {
    return this.outcome().issues.some((i) => i.level === 'error' && prefixes.some((p) => i.code.startsWith(p)));
  }

  private check(): Outcome {
    if (!this.text().trim()) return NOTHING;
    const records = extractRecords(this.text());
    if (this.kind() === 'spf') {
      const r = checkSpf(records);
      return { ...NOTHING, issues: r.issues, record: r.record, lookups: r.record ? r.lookups : null };
    }
    if (this.kind() === 'dkim') {
      const r = checkDkim(records);
      return { ...NOTHING, issues: r.issues, record: r.record };
    }
    const r = checkDmarc(records, this.domain());
    return { ...NOTHING, issues: r.issues, record: r.record, external: r.external };
  }

  private make(): Outcome {
    if (this.kind() === 'dkim') {
      const r = buildDkim({ selector: this.selector(), domain: this.domain(), key: this.key(), testing: this.testing(), strict: this.strict() });
      return { ...NOTHING, issues: r.issues, name: r.name, value: r.value };
    }
    if (this.kind() === 'dmarc') {
      const r = buildDmarc({
        domain: this.domain(), p: this.p(), sp: this.sp(), rua: this.rua(), ruf: this.ruf(), adkim: this.adkim(), aspf: this.aspf(),
      });
      return { ...NOTHING, issues: r.issues, name: r.name, value: r.value, external: r.external };
    }
    const domain = cleanDomain(this.domain());
    const built = buildSpf({ mx: this.mx(), a: this.a(), ip4: this.ip4(), ip6: this.ip6(), include: this.include(), all: this.all() });
    const errors: Issue[] = domain ? built.errors : [{ level: 'error', code: 'domain' }, ...built.errors];
    if (errors.length || !domain) return { ...NOTHING, issues: errors };
    const checked = checkSpf([built.record]);
    return { ...NOTHING, issues: checked.issues, name: domain, value: built.record, lookups: checked.lookups };
  }

  protected issueText(i: Issue): string {
    return this.i18n.t('edr.i.' + i.code, i.params);
  }

  protected setAll(value: string): void {
    if (value === '-all' || value === '~all' || value === '?all') this.all.set(value);
  }

  protected setPolicy(value: string): void {
    const found = POLICIES.find((x) => x === value);
    if (found) this.p.set(found);
  }

  protected setSubPolicy(value: string): void {
    this.sp.set(POLICIES.find((x) => x === value) ?? '');
  }

  protected setAlignment(which: 'adkim' | 'aspf', value: string): void {
    this[which].set(value === 's' ? 's' : 'r');
  }

  protected clear(): void {
    for (const s of [this.domain, this.text, this.ip4, this.ip6, this.include, this.selector, this.key, this.rua, this.ruf]) s.set('');
  }

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    kind: this.kind, action: this.action, domain: this.domain, mx: this.mx, a: this.a, ip4: this.ip4, ip6: this.ip6, include: this.include,
    all: this.all, selector: this.selector, testing: this.testing, strict: this.strict, p: this.p, sp: this.sp, rua: this.rua, ruf: this.ruf,
    adkim: this.adkim, aspf: this.aspf,
  };
  protected readonly shareState = (): ShareData => {
    const data = snapshotShare(this.shared);
    // una chiave privata incollata per errore non deve mai finire in un link
    if (!('error' in parsePublicKey(this.key()))) data['key'] = this.key();
    if (!this.text().includes('PRIVATE')) data['text'] = this.text();
    return data;
  };
  protected restoreShared(data: ShareData): void {
    applyShare(data, { ...this.shared, key: this.key, text: this.text });
  }

  constructor() {
    this.i18n.register(EDR_DICTIONARIES);
  }
}
