// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { ToolDictionaries } from '../../core/i18n/i18n.service';

const it = {
  'rsc.lead':
    'Ripartisci le spese del condominio con le tabelle millesimali o in parti uguali e ottieni il prospetto per ogni unità, da stampare o scaricare.',
  'rsc.tables': 'Tabelle millesimali',
  'rsc.table.name': 'Nome tabella {n}',
  'rsc.table.ph': 'Es. Proprietà, Scale, Ascensore',
  'rsc.table.default': 'Tabella {n}',
  'rsc.table.add': 'Aggiungi tabella',
  'rsc.table.remove': 'Togli la tabella {n}',
  'rsc.remove': 'Togli',
  'rsc.units': 'Unità e millesimi',
  'rsc.unit': 'Unità',
  'rsc.unit.default': 'Unità {n}',
  'rsc.unit.ph': 'Es. interno 3, Rossi',
  'rsc.unit.add': 'Aggiungi unità',
  'rsc.unit.remove': "Togli l'unità {n}",
  'rsc.sum.ok': '{table}: {sum} millesimi, corretto.',
  'rsc.sum.wrong':
    '{table}: {sum} millesimi invece di 1000. Il calcolo ripartisce in proporzione alla somma.',
  'rsc.expenses': 'Spese',
  'rsc.expense.label': 'Voce {n}',
  'rsc.expense.default': 'Spesa {n}',
  'rsc.expense.ph': 'Es. pulizia scale',
  'rsc.expense.add': 'Aggiungi spesa',
  'rsc.expense.remove': 'Togli la spesa {n}',
  'rsc.amount': 'Importo in euro',
  'rsc.split': 'Ripartizione',
  'rsc.equal': 'Parti uguali',
  'rsc.clear': 'Azzera',
  'rsc.out': 'Prospetto per unità',
  'rsc.empty': 'Inserisci i millesimi e almeno un importo per vedere il prospetto.',
  'rsc.grand': 'Totale ripartito: {total}',
  'rsc.total': 'Totale',
  'rsc.csv': 'Scarica CSV',
  'rsc.file': 'ripartizione-spese',
  'rsc.err.share': '{unit}, {table}: millesimi non validi (da 0 a 1000, al massimo tre decimali).',
  'rsc.err.amount': '{expense}: scrivi un importo maggiore di zero, al massimo con due decimali.',
  'rsc.err.emptyTable': '{expense}: la tabella {table} non ha millesimi.',
  'rsc.err.noExpense': 'Inserisci almeno una spesa.',
  'rsc.err.more': 'Altri errori: {n}.',
  'rsc.warn':
    "Il prospetto è un aiuto al calcolo: criteri di ripartizione, tabelle ed eccezioni sono quelli del regolamento di condominio, delle delibere e della legge (artt. 1123 e seguenti del codice civile). In caso di dubbio chiedi all'amministratore.",
  'guide.ripartizione-spese-condominio.step.1':
    'Dai un nome alle tabelle millesimali che ti servono.',
  'guide.ripartizione-spese-condominio.step.2':
    'Aggiungi le unità e scrivi i millesimi di ciascuna.',
  'guide.ripartizione-spese-condominio.step.3':
    'Inserisci le spese e scegli tabella o parti uguali.',
  'guide.ripartizione-spese-condominio.step.4':
    'Controlla il prospetto, poi stampalo o scarica il CSV.',
  'guide.ripartizione-spese-condominio.q.1': 'Che fine fanno i centesimi che non si dividono?',
  'guide.ripartizione-spese-condominio.a.1':
    'Ogni spesa è divisa in centesimi interi: i centesimi avanzati vanno uno per volta alle unità con il resto più alto (a parità, a quella che viene prima), così il totale torna esatto.',
  'guide.ripartizione-spese-condominio.q.2': 'Come si usa una tabella scale o ascensore?',
  'guide.ripartizione-spese-condominio.a.2':
    'Crea una tabella a parte e lascia vuote le unità che non partecipano: pagheranno zero per le spese di quella tabella.',
  'guide.ripartizione-spese-condominio.q.3': 'Cosa succede se i millesimi non fanno 1000?',
  'guide.ripartizione-spese-condominio.a.3':
    'Compare un avviso e la spesa è divisa in proporzione alla somma inserita. Conviene comunque controllare la tabella.',
  'guide.ripartizione-spese-condominio.q.4': 'Calcola anche conguagli e rate?',
  'guide.ripartizione-spese-condominio.a.4':
    "No: ripartisce le spese inserite. Acconti versati, saldi dell'anno prima e scadenze vanno gestiti a parte.",
  'guide.ripartizione-spese-condominio.privacy':
    'Nomi, millesimi e importi restano nel browser e non vengono salvati. Il link di condivisione, se lo copi, contiene i dati inseriti.',
};

const en: typeof it = {
  'rsc.lead':
    'Split condominium expenses by millesimal tables or in equal parts and get the statement for each unit, ready to print or download.',
  'rsc.tables': 'Millesimal tables',
  'rsc.table.name': 'Table {n} name',
  'rsc.table.ph': 'E.g. Ownership, Stairs, Lift',
  'rsc.table.default': 'Table {n}',
  'rsc.table.add': 'Add table',
  'rsc.table.remove': 'Remove table {n}',
  'rsc.remove': 'Remove',
  'rsc.units': 'Units and shares',
  'rsc.unit': 'Unit',
  'rsc.unit.default': 'Unit {n}',
  'rsc.unit.ph': 'E.g. flat 3, Smith',
  'rsc.unit.add': 'Add unit',
  'rsc.unit.remove': 'Remove unit {n}',
  'rsc.sum.ok': '{table}: {sum} thousandths, correct.',
  'rsc.sum.wrong':
    '{table}: {sum} thousandths instead of 1000. The split is proportional to the sum.',
  'rsc.expenses': 'Expenses',
  'rsc.expense.label': 'Item {n}',
  'rsc.expense.default': 'Expense {n}',
  'rsc.expense.ph': 'E.g. stair cleaning',
  'rsc.expense.add': 'Add expense',
  'rsc.expense.remove': 'Remove expense {n}',
  'rsc.amount': 'Amount in euro',
  'rsc.split': 'Split by',
  'rsc.equal': 'Equal parts',
  'rsc.clear': 'Clear',
  'rsc.out': 'Statement per unit',
  'rsc.empty': 'Enter the shares and at least one amount to see the statement.',
  'rsc.grand': 'Total split: {total}',
  'rsc.total': 'Total',
  'rsc.csv': 'Download CSV',
  'rsc.file': 'condo-expenses',
  'rsc.err.share': '{unit}, {table}: invalid share (0 to 1000, at most three decimals).',
  'rsc.err.amount': '{expense}: enter an amount above zero, with at most two decimals.',
  'rsc.err.emptyTable': '{expense}: table {table} has no shares.',
  'rsc.err.noExpense': 'Enter at least one expense.',
  'rsc.err.more': 'More errors: {n}.',
  'rsc.warn':
    "The statement is a calculation aid: split criteria, tables and exceptions are set by the condominium rules, the owners' resolutions and Italian law (art. 1123 onwards of the Civil Code). If in doubt, ask the building administrator.",
  'guide.ripartizione-spese-condominio.step.1': 'Name the millesimal tables you need.',
  'guide.ripartizione-spese-condominio.step.2': 'Add the units and enter the shares of each one.',
  'guide.ripartizione-spese-condominio.step.3':
    'Enter the expenses and choose a table or equal parts.',
  'guide.ripartizione-spese-condominio.step.4':
    'Check the statement, then print it or download the CSV.',
  'guide.ripartizione-spese-condominio.q.1': 'What happens to the cents that cannot be divided?',
  'guide.ripartizione-spese-condominio.a.1':
    'Each expense is split into whole cents: leftover cents go one at a time to the units with the largest remainder (ties go to the one listed first), so the total matches exactly.',
  'guide.ripartizione-spese-condominio.q.2': 'How do I use a stairs or lift table?',
  'guide.ripartizione-spese-condominio.a.2':
    'Create a separate table and leave empty the units that do not take part: they pay nothing for expenses on that table.',
  'guide.ripartizione-spese-condominio.q.3': 'What if the shares do not add up to 1000?',
  'guide.ripartizione-spese-condominio.a.3':
    'A warning appears and the expense is split in proportion to the sum entered. Check the table anyway.',
  'guide.ripartizione-spese-condominio.q.4': 'Does it handle balances and instalments?',
  'guide.ripartizione-spese-condominio.a.4':
    'No: it splits the expenses you enter. Payments on account, previous balances and due dates are handled separately.',
  'guide.ripartizione-spese-condominio.privacy':
    'Names, shares and amounts stay in your browser and are not saved. The share link, if you copy it, contains the data you entered.',
};

export const RSC_DICTIONARIES: ToolDictionaries = { it, en };
