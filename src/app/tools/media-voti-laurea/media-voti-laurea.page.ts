// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  Exam,
  LodeValue,
  MAX_EXAMS,
  ROUNDINGS,
  Rounding,
  RowCheck,
  checkRow,
  computeStats,
  examsToText,
  formatCenti,
  neededAverage,
  parseCenti,
  parseExams,
  simulateDegree,
} from './media-voti-laurea';
import { MVL_DICTIONARIES } from './media-voti-laurea.i18n';
import { SHARE_SCHEMA } from './media-voti-laurea.share';

interface ExamRow {
  id: number;
  grade: string;
  lode: boolean;
  cfu: string;
}

interface RowView {
  row: ExamRow;
  check: RowCheck;
  /** Messaggio da mostrare nella cella «Nota» (errore o idoneità). */
  note: string;
  isError: boolean;
}

const MAX_REMAINING_CFU = 300;

@Component({
  selector: 'app-media-voti-laurea',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './media-voti-laurea.page.html',
  styleUrl: './media-voti-laurea.page.scss',
})
export class MediaVotiLaureaPage {
  protected readonly i18n = inject(I18nService);

  protected readonly maxExams = MAX_EXAMS;
  protected readonly rows = signal<ExamRow[]>([]);
  private nextId = 1;
  protected readonly lodeText = signal<'30' | '33'>('30');
  protected readonly commissionText = signal('');
  protected readonly bonusText = signal('');
  protected readonly rounding = signal<Rounding>('nearest');
  protected readonly targetText = signal('');
  protected readonly remainingText = signal('');
  protected readonly importText = signal('');
  protected readonly importInfo = signal<{ count: number; errors: number[]; truncated: boolean } | null>(null);

  protected readonly lodeOptions = computed<SegmentOption<'30' | '33'>[]>(() => [
    { value: '30', label: this.i18n.t('mvl.lodeValue.30') },
    { value: '33', label: this.i18n.t('mvl.lodeValue.33') },
  ]);
  protected readonly roundingOptions = computed(() => ROUNDINGS.map((r) => ({ value: r, label: this.i18n.t('mvl.sim.rounding.' + r) })));

  private readonly lodeValue = computed<LodeValue>(() => (this.lodeText() === '33' ? 33 : 30));

  // ---- Esami ----

  protected readonly rowViews = computed<RowView[]>(() =>
    this.rows().map((row) => {
      const check = checkRow(row.grade, row.lode, row.cfu);
      let note = '';
      if (check.error) note = this.i18n.t('mvl.err.' + check.error);
      else if (check.exam && check.exam.grade === null) note = this.i18n.t('mvl.note.idoneita');
      return { row, check, note, isError: !!check.error };
    }),
  );
  private readonly exams = computed<Exam[]>(() => this.rowViews().flatMap((v) => (v.check.exam ? [v.check.exam] : [])));
  protected readonly hasRowErrors = computed(() => this.rowViews().some((v) => v.isError));
  protected readonly stats = computed(() => computeStats(this.exams(), this.lodeValue()));
  protected readonly hasStats = computed(() => this.stats().weightedCenti !== null);
  protected readonly exportText = computed(() => examsToText(this.exams()));

  protected cents(value: number | null): string {
    return value === null ? '-' : formatCenti(value, this.i18n.locale());
  }

  // ---- Simulatore ----

  private readonly commission = computed(() => (this.commissionText().trim() === '' ? 0 : parseCenti(this.commissionText())));
  private readonly bonus = computed(() => (this.bonusText().trim() === '' ? 0 : parseCenti(this.bonusText())));
  protected readonly commissionError = computed(() => this.commission() === null);
  protected readonly bonusError = computed(() => this.bonus() === null);
  protected readonly sim = computed(() => {
    const base = this.stats().base110Centi;
    const c = this.commission();
    const b = this.bonus();
    if (base === null || c === null || b === null) return null;
    return simulateDegree(base, c + b, this.rounding());
  });
  protected readonly simFinal = computed(() => {
    const s = this.sim();
    if (!s) return '-';
    return s.finalCenti % 100 === 0 ? String(s.finalCenti / 100) : this.cents(s.finalCenti);
  });

  // ---- Che voto mi serve ----

  private readonly target = computed(() => {
    const v = parseCenti(this.targetText());
    return v !== null && v >= 1800 && v <= 3300 ? v : null;
  });
  protected readonly targetError = computed(() => this.targetText().trim() !== '' && this.target() === null);
  private readonly remaining = computed(() => {
    const s = this.remainingText().trim();
    if (!/^\d{1,3}$/.test(s)) return null;
    const n = Number(s);
    return n >= 1 && n <= MAX_REMAINING_CFU ? n : null;
  });
  protected readonly remainingError = computed(() => this.remainingText().trim() !== '' && this.remaining() === null);
  protected readonly needed = computed(() => {
    const st = this.stats();
    const t = this.target();
    const r = this.remaining();
    if (t === null || r === null || st.weightedCenti === null) return null;
    return neededAverage(st.weightedSum, st.cfuGraded, t, r, this.lodeValue());
  });
  protected readonly neededText = computed(() => {
    const n = this.needed();
    return n?.kind === 'needed' ? this.cents(n.centi) : '-';
  });
  protected readonly goalMessage = computed(() => {
    const n = this.needed();
    const t = this.i18n;
    if (!n) return null;
    if (n.kind === 'any') return t.t('mvl.goal.any');
    if (n.kind === 'unreachable') return t.t('mvl.goal.unreachable', { best: this.cents(n.bestCenti) });
    let m = t.t('mvl.goal.atLeast', { grade: Math.min(n.atLeast, this.lodeValue()) });
    if (n.needsLode) m += ' ' + t.t('mvl.goal.lode', { value: this.lodeValue() });
    return m;
  });

  // ---- Link di condivisione ----

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    lodeText: this.lodeText,
    commissionText: this.commissionText,
    bonusText: this.bonusText,
    rounding: this.rounding,
    targetText: this.targetText,
    remainingText: this.remainingText,
  };
  protected readonly shareState = (): ShareData => ({
    ...snapshotShare(this.shared),
    rows: this.rows()
      .filter((r) => r.grade.trim() !== '' || r.cfu.trim() !== '' || r.lode)
      .map((r) => `${r.grade.trim()}|${r.lode ? 1 : 0}|${r.cfu.trim()}`),
  });

  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    const list = data['rows'];
    if (Array.isArray(list)) {
      this.rows.set(
        list.slice(0, MAX_EXAMS).map((s) => {
          const [grade = '', lode = '0', cfu = ''] = s.split('|');
          return this.newRow(grade, lode === '1', cfu);
        }),
      );
      this.ensureRows();
    }
  }

  constructor() {
    this.i18n.register(MVL_DICTIONARIES);
    this.reset();
  }

  // ---- Azioni ----

  private newRow(grade = '', lode = false, cfu = ''): ExamRow {
    return { id: this.nextId++, grade, lode, cfu };
  }

  /** Almeno tre righe vuote a disposizione. */
  private ensureRows(): void {
    if (this.rows().length === 0) this.rows.set([this.newRow(), this.newRow(), this.newRow()]);
  }

  protected setRow(id: number, patch: Partial<Omit<ExamRow, 'id'>>): void {
    this.rows.update((l) => l.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  protected addRow(): void {
    if (this.rows().length >= MAX_EXAMS) return;
    this.rows.update((l) => [...l, this.newRow()]);
  }

  protected removeRow(id: number): void {
    this.rows.update((l) => (l.length > 1 ? l.filter((r) => r.id !== id) : l));
  }

  protected reset(): void {
    this.rows.set([this.newRow(), this.newRow(), this.newRow()]);
    this.lodeText.set('30');
    this.commissionText.set('');
    this.bonusText.set('');
    this.rounding.set('nearest');
    this.targetText.set('');
    this.remainingText.set('');
    this.importText.set('');
    this.importInfo.set(null);
  }

  protected importExams(append: boolean): void {
    const r = parseExams(this.importText());
    const imported = r.exams.map((e) => this.newRow(e.grade === null ? '' : String(e.grade), e.lode, String(e.cfu)));
    const base = append ? this.rows().filter((x) => x.grade.trim() !== '' || x.cfu.trim() !== '' || x.lode) : [];
    this.rows.set([...base, ...imported].slice(0, MAX_EXAMS));
    this.ensureRows();
    this.importInfo.set({ count: imported.length, errors: r.errors, truncated: r.truncated || base.length + imported.length > MAX_EXAMS });
  }
}
