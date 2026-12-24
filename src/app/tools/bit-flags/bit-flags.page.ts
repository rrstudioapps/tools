// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  type CodeLanguage, type Def, type Field, type Operation, type Width, LANGUAGES, OPERATIONS, WIDTHS,
  fieldValue, flagState, fullMask, generateCode, isShift, operate, parseDefs, parseInteger, parseValue,
  setField, toBinary, toHex, toSigned, toggleFlag, unknownBits,
} from './bit-flags';
import { BFL_DICTIONARIES } from './bit-flags.i18n';
import { SHARE_SCHEMA } from './bit-flags.share';

const EXAMPLE = 'READ\nWRITE\nEXECUTE\nALL = READ | WRITE | EXECUTE\nLEVEL : 3';

@Component({
  selector: 'app-bit-flags',
  imports: [ShareLink, PrivacyNote, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './bit-flags.page.html',
  styleUrl: './bit-flags.page.scss',
})
export class BitFlagsPage {
  protected readonly i18n = inject(I18nService);

  protected readonly widths = WIDTHS;
  protected readonly operations = OPERATIONS;
  protected readonly languages = LANGUAGES;
  protected readonly languageNames: Record<CodeLanguage, string> = { c: 'C / C++', csharp: 'C#', typescript: 'TypeScript', python: 'Python', rust: 'Rust' };

  protected readonly width = signal('32');
  protected readonly defs = signal(EXAMPLE);
  protected readonly value = signal('3');
  protected readonly op = signal<Operation>('and');
  protected readonly operand = signal('6');
  protected readonly language = signal<CodeLanguage>('c');
  /** Campo il cui ultimo numero scritto non ci sta. */
  protected readonly badField = signal('');

  protected readonly bitsCount = computed(() => Number(this.width()) as Width);
  private readonly parsedDefs = computed(() => parseDefs(this.defs(), this.bitsCount()));
  private readonly list = computed<Def[]>(() => {
    const r = this.parsedDefs();
    return r.ok ? r.defs : [];
  });
  protected readonly defsError = computed(() => {
    const r = this.parsedDefs();
    return r.ok ? '' : this.i18n.t('bfl.err.' + r.error, { line: r.line });
  });
  protected readonly current = computed(() => parseValue(this.value(), this.bitsCount()));
  protected readonly valueError = computed(() => (this.current() === null ? this.i18n.t('bfl.err.value', { n: this.bitsCount() }) : ''));

  protected readonly forms = computed(() => {
    const v = this.current();
    if (v === null) return [];
    const w = this.bitsCount();
    return [
      { id: 'dec', label: this.i18n.t('bfl.dec'), text: v.toString() },
      { id: 'signed', label: this.i18n.t('bfl.signed'), text: toSigned(v, w).toString() },
      { id: 'hex', label: this.i18n.t('bfl.hex'), text: toHex(v, w) },
      { id: 'bin', label: this.i18n.t('bfl.bin'), text: toBinary(v, w) },
      { id: 'oct', label: this.i18n.t('bfl.oct'), text: '0o' + v.toString(8) },
    ];
  });

  protected readonly flags = computed(() => {
    const v = this.current() ?? 0n;
    const w = this.bitsCount();
    return this.list()
      .filter((d) => d.kind === 'flag')
      .map((d) => ({ name: d.name, mask: d.mask, hex: toHex(d.mask, w), state: flagState(v, d.mask), locked: d.mask === 0n && v === 0n }));
  });

  protected readonly fields = computed(() => {
    const v = this.current() ?? 0n;
    return this.list()
      .filter((d): d is Field => d.kind === 'field')
      .map((f) => ({ field: f, value: fieldValue(v, f).toString(), max: fullMask(f.bits).toString(), from: f.shift, to: f.shift + f.bits - 1 }));
  });

  protected readonly unknown = computed(() => {
    const v = this.current();
    if (v === null || !this.list().length) return '';
    const rest = unknownBits(v, this.list());
    return rest === 0n ? '' : toHex(rest, this.bitsCount());
  });

  /** I bit dal più alto al più basso, con i nomi che li usano (le combinazioni di più flag no). */
  protected readonly bits = computed(() => {
    const v = this.current() ?? 0n;
    const list = this.list();
    return Array.from({ length: this.bitsCount() }, (_, i) => {
      const bit = this.bitsCount() - 1 - i;
      const mask = 1n << BigInt(bit);
      const names = list.filter((d) => (d.mask & mask) !== 0n && (d.kind === 'field' || d.mask === mask)).map((d) => d.name);
      const label = this.i18n.t('bfl.bit', { n: bit }) + (names.length ? ` (${names.join(', ')})` : '');
      return { bit, mask, on: (v & mask) !== 0n, named: names.length > 0, label };
    });
  });

  protected readonly shift = computed(() => isShift(this.op()));
  protected readonly opResult = computed(() => {
    const a = this.current();
    const w = this.bitsCount();
    if (a === null) return null;
    const b = this.op() === 'not' ? 0n : this.shift() ? parseInteger(this.operand()) : parseValue(this.operand(), w);
    if (b === null) return null;
    const r = operate(this.op(), a, b, w);
    return r === null ? null : { value: r, dec: r.toString(), hex: toHex(r, w), bin: toBinary(r, w) };
  });
  protected readonly operandError = computed(() => {
    if (this.current() === null || this.opResult()) return '';
    return this.i18n.t(this.shift() ? 'bfl.err.shift' : 'bfl.err.operand', { n: this.bitsCount() });
  });

  protected readonly code = computed(() => (this.list().length ? generateCode(this.language(), this.list(), this.bitsCount()) : ''));

  // Link di condivisione: solo definizioni e impostazioni, nell'hash dell'URL (vedi shared/share-link.ts)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { width: this.width, defs: this.defs, value: this.value, op: this.op, operand: this.operand, language: this.language };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.badField.set('');
  }

  constructor() {
    this.i18n.register(BFL_DICTIONARIES);
  }

  private write(v: bigint): void {
    this.badField.set('');
    this.value.set(toHex(v, this.bitsCount()));
  }

  protected setValue(text: string): void {
    this.badField.set('');
    this.value.set(text);
  }

  protected toggle(mask: bigint): void {
    this.write(toggleFlag(this.current() ?? 0n, mask));
  }

  /** Il flag a zero si «attiva» azzerando il valore (quando è già zero la casella è bloccata). */
  protected toggleNamed(mask: bigint): void {
    if (mask === 0n) this.write(0n);
    else this.toggle(mask);
  }

  protected flipBit(mask: bigint): void {
    this.write((this.current() ?? 0n) ^ mask);
  }

  protected writeField(field: Field, text: string): void {
    const n = parseInteger(text);
    const next = n === null ? null : setField(this.current() ?? 0n, field, n);
    if (next === null) this.badField.set(field.name);
    else this.write(next);
  }

  protected useResult(): void {
    const r = this.opResult();
    if (r) this.write(r.value);
  }

  protected clear(): void {
    this.defs.set('');
    this.operand.set('');
    this.write(0n);
  }
}
