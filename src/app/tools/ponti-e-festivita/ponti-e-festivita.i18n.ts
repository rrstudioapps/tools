// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { ToolDictionaries } from '../../core/i18n/i18n.service';

// I nomi delle feste restano in italiano anche nella versione inglese, con la traduzione accanto.
const it = {
  'pf.h1': 'Ponti e festività {year}',
  'pf.lead':
    'Tutte le festività nazionali italiane del {year} con il giorno della settimana, i ponti, le ferie da prendere per fare più giorni liberi e i giorni lavorativi di ogni mese. Scarica il calendario o stampalo.',
  'pf.nav.aria': 'Altri anni',
  'pf.nav.prev': 'Anno {year}',
  'pf.nav.next': 'Anno {year}',
  'pf.nav.all': 'Tutti gli anni',

  'pf.brief.title': 'In breve',
  'pf.brief.easter': 'Pasqua {year}',
  'pf.brief.easter.q': 'Quando cade Pasqua {year}?',
  'pf.brief.easter.a': 'Pasqua {year} cade domenica {easter}; il Lunedì dell’Angelo (Pasquetta) è lunedì {monday}.',
  'pf.brief.holidays': 'Festività',
  'pf.brief.holidays.v': '{n} ({w} in un giorno feriale)',
  'pf.brief.workdays': 'Giorni lavorativi',
  'pf.brief.workdays.v': '{n} su {days} giorni',
  'pf.brief.best': 'Ponte migliore',
  'pf.brief.best.v': '{leave} di ferie → {free} giorni liberi',

  'pf.holidays.title': 'Festività {year}',
  'pf.col.date': 'Data',
  'pf.col.weekday': 'Giorno',
  'pf.col.holiday': 'Festività',
  'pf.col.note': 'Note',
  'pf.note.saturday': 'Cade di sabato: nessun giorno libero in più',
  'pf.note.sunday': 'Cade di domenica: nessun giorno libero in più',
  'pf.note.long': 'Weekend lungo di 3 giorni, senza ferie',
  'pf.note.bridge': 'Ponte: 1 giorno di ferie → 4 giorni liberi',
  'pf.note.linked': 'Già attaccata al fine settimana: nessuna ferie da prendere',
  'pf.note.midweek': 'A metà settimana: 2 giorni di ferie → 5 giorni liberi',
  'pf.weekend.legend': 'Le righe segnate «fine settimana» cadono di sabato o di domenica.',
  'pf.weekend.tag': 'Fine settimana',

  'pf.classic.title': 'Ponti da 1 giorno di ferie',
  'pf.classic.lead': 'Una festa di martedì o di giovedì: con un solo giorno di ferie (il lunedì prima o il venerdì dopo) fai 4 giorni liberi di fila.',
  'pf.classic.none': 'Nel {year} nessuna festa cade di martedì o di giovedì senza essere già collegata al fine settimana: non ci sono ponti da 1 giorno.',
  'pf.col.leave': 'Ferie',
  'pf.col.free': 'Giorni liberi',
  'pf.col.period': 'Periodo',

  'pf.combos.title': 'Giorni di ferie → giorni liberi',
  'pf.combos.lead':
    'Per ogni numero di giorni di ferie, il periodo che dà più giorni liberi di fila (fine settimana e festività comprese). Vale anche a cavallo d’anno, come tra Natale e l’Epifania.',
  'pf.col.leaveCount': 'Giorni di ferie',
  'pf.col.leaveDays': 'Ferie da prendere',
  'pf.col.holidays': 'Con le feste',

  'pf.best.title': 'I ponti migliori del {year}',
  'pf.best.lead': 'In ordine di giorni liberi per ogni giorno di ferie. I periodi che si sovrappongono a uno già in classifica non sono ripetuti.',
  'pf.best.item': '{leave} di ferie → {free} giorni liberi',
  'pf.col.rank': '#',
  'pf.col.ratio': 'Resa',
  'pf.ratio': '{r} giorni per giorno di ferie',

  'pf.workdays.title': 'Giorni lavorativi {year}',
  'pf.workdays.lead': 'Da lunedì a venerdì, meno le festività nazionali. Sabato e domenica non contano; i patroni e le chiusure aziendali non sono inclusi.',
  'pf.col.month': 'Mese',
  'pf.col.weekdays': 'Lun–ven',
  'pf.col.holidaysWk': 'Festività',
  'pf.col.workdays': 'Lavorativi',
  'pf.col.total': 'Totale {year}',

  'pf.export.title': 'Calendario e stampa',
  'pf.export.lead': 'Il file .ics contiene le festività del {year} come eventi di un giorno intero: si apre con Google Calendar, Apple Calendar, Outlook e gli altri.',
  'pf.export.ics': 'Scarica il calendario (.ics)',
  'pf.export.done': 'Scaricato festivita-italia-{year}.ics',
  'pf.ics.name': 'Festività italiane {year}',

  'pf.source':
    'Fonte: Legge 260/1949 e successive modifiche, compresa la Legge 151/2025 che dal 2026 aggiunge il 4 ottobre (San Francesco d’Assisi). Pasqua calcolata con l’algoritmo di Gauss (forma di Meeus). Indicativo: ferie e chiusure dipendono dal contratto.',

  'pf.index.lead': 'Un calendario per ogni anno: festività italiane, ponti, ferie da prendere e giorni lavorativi. Scegli l’anno.',
  'pf.index.go': 'Vai al {year}',
  'pf.index.now': 'Anno in corso',
  'pf.index.years': 'Tutti gli anni',

  'pf.h.capodanno': 'Capodanno',
  'pf.h.epifania': 'Epifania',
  'pf.h.pasqua': 'Pasqua',
  'pf.h.pasquetta': 'Lunedì dell’Angelo',
  'pf.h.liberazione': 'Festa della Liberazione',
  'pf.h.lavoro': 'Festa del Lavoro',
  'pf.h.repubblica': 'Festa della Repubblica',
  'pf.h.ferragosto': 'Assunzione (Ferragosto)',
  'pf.h.san-francesco': 'San Francesco d’Assisi',
  'pf.h.ognissanti': 'Ognissanti',
  'pf.h.immacolata': 'Immacolata Concezione',
  'pf.h.natale': 'Natale',
  'pf.h.santo-stefano': 'Santo Stefano',
};

const en: typeof it = {
  'pf.h1': 'Italian holidays and bridge days {year}',
  'pf.lead':
    'All Italian public holidays in {year} with the weekday, the bridge days, the leave to take for a longer break and the working days of each month. Download the calendar or print it.',
  'pf.nav.aria': 'Other years',
  'pf.nav.prev': 'Year {year}',
  'pf.nav.next': 'Year {year}',
  'pf.nav.all': 'All years',

  'pf.brief.title': 'At a glance',
  'pf.brief.easter': 'Easter {year}',
  'pf.brief.easter.q': 'When is Easter {year}?',
  'pf.brief.easter.a': 'Easter {year} is on Sunday {easter}; Easter Monday (Lunedì dell’Angelo, “Pasquetta”) is on Monday {monday}.',
  'pf.brief.holidays': 'Public holidays',
  'pf.brief.holidays.v': '{n} ({w} on a weekday)',
  'pf.brief.workdays': 'Working days',
  'pf.brief.workdays.v': '{n} out of {days} days',
  'pf.brief.best': 'Best bridge',
  'pf.brief.best.v': '{leave} leave → {free} days off',

  'pf.holidays.title': 'Public holidays {year}',
  'pf.col.date': 'Date',
  'pf.col.weekday': 'Day',
  'pf.col.holiday': 'Holiday',
  'pf.col.note': 'Notes',
  'pf.note.saturday': 'Falls on a Saturday: no extra day off',
  'pf.note.sunday': 'Falls on a Sunday: no extra day off',
  'pf.note.long': '3-day long weekend, no leave needed',
  'pf.note.bridge': 'Bridge: 1 leave day → 4 days off',
  'pf.note.linked': 'Already next to the weekend: no leave needed',
  'pf.note.midweek': 'Midweek: 2 leave days → 5 days off',
  'pf.weekend.legend': 'Rows marked “weekend” fall on a Saturday or a Sunday.',
  'pf.weekend.tag': 'Weekend',

  'pf.classic.title': 'Bridges with 1 leave day',
  'pf.classic.lead': 'A holiday on a Tuesday or a Thursday: with one leave day (the Monday before or the Friday after) you get 4 days off in a row.',
  'pf.classic.none': 'In {year} no holiday falls on a Tuesday or a Thursday without already touching the weekend: there are no 1-day bridges.',
  'pf.col.leave': 'Leave',
  'pf.col.free': 'Days off',
  'pf.col.period': 'Period',

  'pf.combos.title': 'Leave days → days off',
  'pf.combos.lead':
    'For each number of leave days, the period that gives the longest break in a row (weekends and holidays included). It also works across the new year, like between Christmas and Epiphany.',
  'pf.col.leaveCount': 'Leave days',
  'pf.col.leaveDays': 'Leave to take',
  'pf.col.holidays': 'With holidays',

  'pf.best.title': 'The best bridges of {year}',
  'pf.best.lead': 'Ranked by days off per leave day. Periods that overlap one already listed are not repeated.',
  'pf.best.item': '{leave} leave → {free} days off',
  'pf.col.rank': '#',
  'pf.col.ratio': 'Return',
  'pf.ratio': '{r} days per leave day',

  'pf.workdays.title': 'Working days {year}',
  'pf.workdays.lead': 'Monday to Friday, minus the national holidays. Saturdays and Sundays do not count; patron saints and company closures are not included.',
  'pf.col.month': 'Month',
  'pf.col.weekdays': 'Mon–Fri',
  'pf.col.holidaysWk': 'Holidays',
  'pf.col.workdays': 'Working days',
  'pf.col.total': 'Total {year}',

  'pf.export.title': 'Calendar and print',
  'pf.export.lead': 'The .ics file holds the {year} holidays as all-day events: it opens in Google Calendar, Apple Calendar, Outlook and the others.',
  'pf.export.ics': 'Download the calendar (.ics)',
  'pf.export.done': 'Downloaded festivita-italia-{year}.ics',
  'pf.ics.name': 'Italian public holidays {year}',

  'pf.source':
    'Source: Law 260/1949 and later amendments, including Law 151/2025, which adds 4 October (St Francis of Assisi) from 2026. Easter by Gauss’s algorithm (Meeus form). Indicative: leave and closures depend on your contract.',

  'pf.index.lead': 'A calendar for each year: Italian public holidays, bridge days, leave to take and working days. Pick the year.',
  'pf.index.go': 'Go to {year}',
  'pf.index.now': 'Current year',
  'pf.index.years': 'All years',

  'pf.h.capodanno': 'Capodanno (New Year’s Day)',
  'pf.h.epifania': 'Epifania (Epiphany)',
  'pf.h.pasqua': 'Pasqua (Easter)',
  'pf.h.pasquetta': 'Lunedì dell’Angelo (Easter Monday)',
  'pf.h.liberazione': 'Festa della Liberazione (Liberation Day)',
  'pf.h.lavoro': 'Festa del Lavoro (Labour Day)',
  'pf.h.repubblica': 'Festa della Repubblica (Republic Day)',
  'pf.h.ferragosto': 'Assunzione (Ferragosto, Assumption)',
  'pf.h.san-francesco': 'San Francesco d’Assisi (St Francis)',
  'pf.h.ognissanti': 'Ognissanti (All Saints’ Day)',
  'pf.h.immacolata': 'Immacolata Concezione (Immaculate Conception)',
  'pf.h.natale': 'Natale (Christmas)',
  'pf.h.santo-stefano': 'Santo Stefano (St Stephen’s Day)',
};

export const PONTI_E_FESTIVITA_DICTIONARIES: ToolDictionaries = { it, en };
