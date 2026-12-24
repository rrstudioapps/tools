// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import type { ToolDictionaries } from '../../core/i18n/i18n.service';

const it = {
  'ssh.lead':
    'Genera una coppia di chiavi SSH nel browser: Ed25519 oppure RSA 2048, 3072 o 4096 bit. Ottieni la chiave pubblica nel formato di authorized_keys, la privata in formato OpenSSH o PKCS#8 e l\'impronta SHA256 come la mostra ssh-keygen -l.',
  'ssh.options': 'Impostazioni',
  'ssh.type': 'Tipo di chiave',
  'ssh.noEd': 'Questo browser non sa generare chiavi Ed25519 con WebCrypto: sono disponibili solo le chiavi RSA.',
  'ssh.comment': 'Commento (facoltativo)',
  'ssh.comment.ph': 'es. mario@portatile',
  'ssh.generate': 'Genera la coppia di chiavi',
  'ssh.clear': 'Cancella',
  'ssh.hint': 'Ed25519 è la scelta consigliata: chiavi corte e veloci. RSA serve solo per sistemi più vecchi; 4096 bit può richiedere alcuni secondi.',
  'ssh.busy': 'Generazione in corso…',
  'ssh.empty': 'Scegli il tipo di chiave e premi il pulsante per generare la coppia.',
  'ssh.fingerprint': 'Impronta (fingerprint)',
  'ssh.bits.ed': 'Ed25519, {bits} bit',
  'ssh.bits.rsa': 'RSA, {bits} bit',
  'ssh.public': 'Chiave pubblica',
  'ssh.public.desc': 'Una sola riga: incollala in ~/.ssh/authorized_keys sul server o nelle impostazioni del servizio (GitHub, GitLab…).',
  'ssh.private': 'Chiave privata',
  'ssh.private.warn': 'La chiave privata è mostrata NON cifrata: chiunque la copi può accedere ai server che accettano la chiave pubblica. Non condividerla, non incollarla in chat o ticket e, se la salvi, proteggi il file (chmod 600).',
  'ssh.openssh': 'Formato OpenSSH (BEGIN OPENSSH PRIVATE KEY)',
  'ssh.pkcs8': 'Formato PKCS#8 (BEGIN PRIVATE KEY)',
  'ssh.passphrase':
    'Non è possibile proteggere la chiave con una passphrase qui: il formato OpenSSH cifrato richiede bcrypt_pbkdf, che il browser non offre e che non aggiungiamo come dipendenza. Aggiungila dopo, in locale, con ssh-keygen -p -f nome_file.',
  'ssh.err.generate': 'Non è stato possibile generare la chiave con questo browser.',
  'ssh.info.use.title': 'Come si usa',
  'ssh.info.use.desc':
    'Salva la privata come ~/.ssh/id_ed25519 (o id_rsa) con permessi 600 e la pubblica accanto come .pub; poi copia la riga pubblica sul server o nel servizio che vuoi usare.',
  'ssh.info.which.title': 'Ed25519 o RSA',
  'ssh.info.which.desc':
    'Ed25519 è moderno, veloce e con chiavi brevi, supportato da OpenSSH da anni. RSA da almeno 3072 bit resta utile per software molto datato.',
  'ssh.info.priv.title': 'Privacy',
  'ssh.info.priv.desc':
    'Le chiavi sono create nel tuo browser con WebCrypto e non vengono mai inviate, salvate né messe in un link. Chiudendo la pagina spariscono: scaricale se ti servono.',
  'guide.ssh-key-generator.step.1': 'Scegli Ed25519, oppure RSA se il server è vecchio, e aggiungi un commento per riconoscere la chiave.',
  'guide.ssh-key-generator.step.2': 'Genera la coppia e salva la chiave privata in ~/.ssh con permessi 600.',
  'guide.ssh-key-generator.step.3': 'Copia la riga pubblica in ~/.ssh/authorized_keys sul server, o nelle impostazioni di GitHub o GitLab.',
  'guide.ssh-key-generator.q.1': 'Quale delle due chiavi va sul server?',
  'guide.ssh-key-generator.a.1': 'Solo la pubblica, quella su una riga che comincia con ssh-ed25519 o ssh-rsa. La privata resta sul tuo computer: chi la ha può entrare al posto tuo.',
  'guide.ssh-key-generator.q.2': 'Come aggiungo una passphrase?',
  'guide.ssh-key-generator.a.2': 'Qui la chiave privata esce non cifrata. Dopo averla salvata esegui ssh-keygen -p -f ~/.ssh/id_ed25519 e scegli la passphrase: il file viene protetto senza cambiare la chiave pubblica.',
  'guide.ssh-key-generator.q.3': 'Perché ssh dice che i permessi sono troppo aperti?',
  'guide.ssh-key-generator.a.3': 'Il file della chiave privata deve essere leggibile solo da te: esegui chmod 600 sul file e chmod 700 sulla cartella .ssh. Altrimenti ssh si rifiuta di usarla.',
  'guide.ssh-key-generator.q.4': 'È sicuro generare una chiave nel browser?',
  'guide.ssh-key-generator.a.4': 'La chiave nasce sul tuo dispositivo con WebCrypto e non viene inviata. Per server importanti resta preferibile ssh-keygen sulla macchina che userà la chiave, così la privata non passa mai dalla cartella dei download.',
  'guide.ssh-key-generator.privacy': 'Le chiavi vengono create nel tuo browser e spariscono quando chiudi la pagina.',
};

const en: typeof it = {
  'ssh.lead':
    'Generate an SSH key pair in your browser: Ed25519 or RSA 2048, 3072 or 4096 bits. You get the public key in authorized_keys format, the private key in OpenSSH or PKCS#8 format and the SHA256 fingerprint as ssh-keygen -l shows it.',
  'ssh.options': 'Settings',
  'ssh.type': 'Key type',
  'ssh.noEd': 'This browser cannot generate Ed25519 keys with WebCrypto: only RSA keys are available.',
  'ssh.comment': 'Comment (optional)',
  'ssh.comment.ph': 'e.g. mario@laptop',
  'ssh.generate': 'Generate the key pair',
  'ssh.clear': 'Clear',
  'ssh.hint': 'Ed25519 is the recommended choice: short, fast keys. RSA is only for older systems; 4096 bits can take a few seconds.',
  'ssh.busy': 'Generating…',
  'ssh.empty': 'Pick the key type and press the button to generate the pair.',
  'ssh.fingerprint': 'Fingerprint',
  'ssh.bits.ed': 'Ed25519, {bits} bits',
  'ssh.bits.rsa': 'RSA, {bits} bits',
  'ssh.public': 'Public key',
  'ssh.public.desc': 'A single line: paste it into ~/.ssh/authorized_keys on the server or into the service settings (GitHub, GitLab…).',
  'ssh.private': 'Private key',
  'ssh.private.warn': 'The private key is shown UNENCRYPTED: anyone who copies it can log in to the servers that accept the public key. Do not share it, do not paste it into chats or tickets and, if you save it, protect the file (chmod 600).',
  'ssh.openssh': 'OpenSSH format (BEGIN OPENSSH PRIVATE KEY)',
  'ssh.pkcs8': 'PKCS#8 format (BEGIN PRIVATE KEY)',
  'ssh.passphrase':
    'Protecting the key with a passphrase is not possible here: the encrypted OpenSSH format needs bcrypt_pbkdf, which the browser does not offer and which we do not add as a dependency. Add one afterwards, locally, with ssh-keygen -p -f file_name.',
  'ssh.err.generate': 'The key could not be generated with this browser.',
  'ssh.info.use.title': 'How to use it',
  'ssh.info.use.desc':
    'Save the private key as ~/.ssh/id_ed25519 (or id_rsa) with permissions 600 and the public one next to it as .pub; then copy the public line to the server or service you want to use.',
  'ssh.info.which.title': 'Ed25519 or RSA',
  'ssh.info.which.desc':
    'Ed25519 is modern, fast and has short keys, supported by OpenSSH for years. RSA of at least 3072 bits is still useful for very old software.',
  'ssh.info.priv.title': 'Privacy',
  'ssh.info.priv.desc':
    'Keys are created in your browser with WebCrypto and are never sent, stored or put in a link. They disappear when you close the page: download them if you need them.',
  'guide.ssh-key-generator.step.1': 'Choose Ed25519, or RSA if the server is old, and add a comment to recognize the key.',
  'guide.ssh-key-generator.step.2': 'Generate the pair and save the private key in ~/.ssh with permissions 600.',
  'guide.ssh-key-generator.step.3': 'Copy the public line to ~/.ssh/authorized_keys on the server, or to your GitHub or GitLab settings.',
  'guide.ssh-key-generator.q.1': 'Which of the two keys goes on the server?',
  'guide.ssh-key-generator.a.1': 'Only the public one, the single line starting with ssh-ed25519 or ssh-rsa. The private key stays on your computer: whoever has it can log in as you.',
  'guide.ssh-key-generator.q.2': 'How do I add a passphrase?',
  'guide.ssh-key-generator.a.2': 'The private key comes out unencrypted here. After saving it, run ssh-keygen -p -f ~/.ssh/id_ed25519 and choose the passphrase: the file is protected without changing the public key.',
  'guide.ssh-key-generator.q.3': 'Why does ssh say the permissions are too open?',
  'guide.ssh-key-generator.a.3': 'The private key file must be readable only by you: run chmod 600 on the file and chmod 700 on the .ssh folder. Otherwise ssh refuses to use it.',
  'guide.ssh-key-generator.q.4': 'Is it safe to generate a key in the browser?',
  'guide.ssh-key-generator.a.4': 'The key is created on your device with WebCrypto and is not sent. For important servers ssh-keygen on the machine that will use the key is still preferable, so the private key never passes through the downloads folder.',
  'guide.ssh-key-generator.privacy': 'Keys are created in your browser and disappear when you close the page.',
};

export const SSH_DICTIONARIES: ToolDictionaries = { it, en };
