// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { ToolDictionaries } from '../../core/i18n/i18n.service';

const it = {
  'qbo.lead':
    "Crea il codice QR che compila un bonifico SEPA: chi paga lo inquadra con l'app della banca e trova già IBAN, importo e causale.",
  'qbo.form': 'Dati del bonifico',
  'qbo.name': 'Beneficiario',
  'qbo.iban': 'IBAN del beneficiario',
  'qbo.amount': 'Importo in euro',
  'qbo.amount.hint': "Se lo lasci vuoto, l'importo lo scrive chi paga.",
  'qbo.text': 'Causale',
  'qbo.bic': 'BIC',
  'qbo.bic.hint':
    'Obbligatorio con la versione 001 e per i conti fuori dallo Spazio economico europeo.',
  'qbo.purpose': 'Codice scopo',
  'qbo.purpose.hint': 'Fino a 4 caratteri, per esempio CHAR per una donazione.',
  'qbo.version': 'Versione del formato',
  'qbo.optional': 'facoltativo',
  'qbo.clear': 'Azzera',
  'qbo.out': 'Codice QR',
  'qbo.alt': 'Codice QR del bonifico SEPA',
  'qbo.empty': 'Scrivi beneficiario e IBAN per vedere il codice.',
  'qbo.bytes': 'Dati nel codice: {n} byte su {max}.',
  'qbo.payload': 'Testo contenuto nel codice',
  'qbo.png': 'Scarica PNG',
  'qbo.svg': 'Scarica SVG',
  'qbo.copy': 'Copia il testo',
  'qbo.file': 'qr-bonifico',
  'qbo.warn':
    'Il formato EPC è letto da molte app bancarie europee, ma in Italia il supporto varia da banca a banca. Prima di distribuire il codice prova a inquadrarlo, e controlla sempre i dati mostrati dalla banca prima di confermare.',
  'qbo.err.name': 'Scrivi il nome del beneficiario.',
  'qbo.err.nameLong': 'Il nome del beneficiario può avere al massimo 70 caratteri.',
  'qbo.err.iban': 'IBAN mancante o non valido: controlla lunghezza e cifre.',
  'qbo.err.ibanSepa': "Questo IBAN è di un paese fuori dall'area SEPA.",
  'qbo.err.bic': 'BIC non valido: 8 o 11 caratteri.',
  'qbo.err.bicV1': 'Con la versione 001 il BIC è obbligatorio.',
  'qbo.err.bicExtra': 'Per un conto fuori dallo Spazio economico europeo serve il BIC.',
  'qbo.err.amount': 'Importo non valido: da 0,01 a 999.999.999,99 euro, al massimo due decimali.',
  'qbo.err.purpose': 'Il codice scopo ha da 1 a 4 lettere o cifre.',
  'qbo.err.textLong': 'La causale può avere al massimo 140 caratteri.',
  'qbo.err.tooBig':
    'I dati superano i 331 byte ammessi: accorcia causale o nome (le lettere accentate contano doppio).',
  'guide.qr-bonifico.step.1': 'Scrivi il nome del beneficiario e il suo IBAN.',
  'guide.qr-bonifico.step.2': 'Aggiungi, se vuoi, importo e causale.',
  'guide.qr-bonifico.step.3': 'Scarica il codice in PNG o SVG.',
  'guide.qr-bonifico.step.4':
    "Provalo con l'app della tua banca e controlla i dati prima di condividerlo.",
  'guide.qr-bonifico.q.1': "Che differenza c'è fra la versione 001 e la 002?",
  'guide.qr-bonifico.a.1':
    'La 002 permette di omettere il BIC per i conti nello Spazio economico europeo ed è quella da usare di solito. La 001 lo richiede sempre.',
  'guide.qr-bonifico.q.2': 'Inquadrando il codice parte il pagamento?',
  'guide.qr-bonifico.a.2':
    "No. L'app della banca compila il modulo del bonifico: chi paga controlla i dati e conferma.",
  'guide.qr-bonifico.q.3': 'Il codice scade?',
  'guide.qr-bonifico.a.3':
    'No, i dati sono scritti dentro il codice e non passano da un servizio. Se cambiano IBAN o importo ne serve uno nuovo.',
  'guide.qr-bonifico.q.4': 'È il codice di pagoPA o dei bollettini postali?',
  'guide.qr-bonifico.a.4':
    'No. È lo standard europeo EPC069-12 per i bonifici SEPA in euro; pagoPA e bollettini usano codici diversi.',
  'guide.qr-bonifico.privacy':
    'Il codice è generato nel browser: IBAN, nomi e importi non vengono inviati a nessun server. Il link di condivisione, se lo copi, contiene i dati inseriti.',
};

const en: typeof it = {
  'qbo.lead':
    'Create the QR code that fills in a SEPA credit transfer: the payer scans it with their banking app and finds IBAN, amount and reference already filled in.',
  'qbo.form': 'Transfer details',
  'qbo.name': 'Beneficiary name',
  'qbo.iban': 'Beneficiary IBAN',
  'qbo.amount': 'Amount in euro',
  'qbo.amount.hint': 'If left empty, the payer types the amount.',
  'qbo.text': 'Payment reference',
  'qbo.bic': 'BIC',
  'qbo.bic.hint': 'Required with version 001 and for accounts outside the European Economic Area.',
  'qbo.purpose': 'Purpose code',
  'qbo.purpose.hint': 'Up to 4 characters, for example CHAR for a donation.',
  'qbo.version': 'Format version',
  'qbo.optional': 'optional',
  'qbo.clear': 'Clear',
  'qbo.out': 'QR code',
  'qbo.alt': 'QR code of the SEPA credit transfer',
  'qbo.empty': 'Enter beneficiary and IBAN to see the code.',
  'qbo.bytes': 'Data in the code: {n} of {max} bytes.',
  'qbo.payload': 'Text stored in the code',
  'qbo.png': 'Download PNG',
  'qbo.svg': 'Download SVG',
  'qbo.copy': 'Copy the text',
  'qbo.file': 'sepa-transfer-qr',
  'qbo.warn':
    'Many European banking apps read the EPC format, but support varies from bank to bank, especially in Italy. Try scanning the code before handing it out, and always check the details shown by the bank before confirming.',
  'qbo.err.name': 'Enter the beneficiary name.',
  'qbo.err.nameLong': 'The beneficiary name can have at most 70 characters.',
  'qbo.err.iban': 'Missing or invalid IBAN: check its length and digits.',
  'qbo.err.ibanSepa': 'This IBAN belongs to a country outside the SEPA area.',
  'qbo.err.bic': 'Invalid BIC: 8 or 11 characters.',
  'qbo.err.bicV1': 'Version 001 requires the BIC.',
  'qbo.err.bicExtra': 'An account outside the European Economic Area requires the BIC.',
  'qbo.err.amount': 'Invalid amount: from 0.01 to 999,999,999.99 euro, at most two decimals.',
  'qbo.err.purpose': 'The purpose code has 1 to 4 letters or digits.',
  'qbo.err.textLong': 'The reference can have at most 140 characters.',
  'qbo.err.tooBig':
    'The data exceeds the 331 bytes allowed: shorten the reference or the name (accented letters count twice).',
  'guide.qr-bonifico.step.1': 'Enter the beneficiary name and IBAN.',
  'guide.qr-bonifico.step.2': 'Add amount and reference if you like.',
  'guide.qr-bonifico.step.3': 'Download the code as PNG or SVG.',
  'guide.qr-bonifico.step.4':
    'Test it with your banking app and check the details before sharing it.',
  'guide.qr-bonifico.q.1': 'What is the difference between version 001 and 002?',
  'guide.qr-bonifico.a.1':
    'Version 002 lets you omit the BIC for accounts in the European Economic Area and is the usual choice. Version 001 always requires it.',
  'guide.qr-bonifico.q.2': 'Does scanning the code make the payment?',
  'guide.qr-bonifico.a.2':
    'No. The banking app fills in the transfer form: the payer checks the details and confirms.',
  'guide.qr-bonifico.q.3': 'Does the code expire?',
  'guide.qr-bonifico.a.3':
    'No, the data is stored in the code itself and goes through no service. If the IBAN or amount changes you need a new one.',
  'guide.qr-bonifico.q.4': 'Is this the pagoPA or Italian postal payment slip code?',
  'guide.qr-bonifico.a.4':
    'No. It is the European EPC069-12 standard for SEPA credit transfers in euro; pagoPA and postal slips use different codes.',
  'guide.qr-bonifico.privacy':
    'The code is generated in your browser: IBAN, names and amounts are not sent to any server. The share link, if you copy it, contains the data you entered.',
};

export const QBO_DICTIONARIES: ToolDictionaries = { it, en };
