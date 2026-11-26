// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Gruppo di un modello nell'elenco della pagina. */
export type GigGroup = 'lang' | 'framework' | 'editor' | 'os' | 'tool';

export interface GigTemplate {
  id: string;
  name: string;
  group: GigGroup;
  /** Righe del modello (voci standard scritte a mano; i commenti `#` sono ammessi). */
  lines: string[];
}

export const GIG_GROUPS: GigGroup[] = ['lang', 'framework', 'tool', 'editor', 'os'];

const t = (id: string, name: string, group: GigGroup, lines: string[]): GigTemplate => ({ id, name, group, lines });

/** Modelli curati: voci di uso comune per ogni ambiente. Scritti per questo strumento, non copiati da altre raccolte. */
export const GIG_TEMPLATES: GigTemplate[] = [
  t('node', 'Node.js', 'lang', [
    'node_modules/', 'npm-debug.log*', 'yarn-debug.log*', 'yarn-error.log*', 'pnpm-debug.log*', '.pnpm-store/', '.yarn/cache/',
    '.npm/', '.eslintcache', '*.tsbuildinfo', '.env', '.env.local', '.env.*.local', 'dist/', 'coverage/', '.nyc_output/', '*.tgz',
  ]),
  t('python', 'Python', 'lang', [
    '__pycache__/', '*.py[cod]', '*$py.class', '*.egg-info/', '.eggs/', 'build/', 'dist/', '.venv/', 'venv/', 'env/', '.pytest_cache/',
    '.mypy_cache/', '.ruff_cache/', '.tox/', '.coverage', 'htmlcov/', '.ipynb_checkpoints/', '.env',
  ]),
  t('java', 'Java', 'lang', ['*.class', '*.jar', '*.war', '*.ear', 'hs_err_pid*', 'replay_pid*', 'target/', 'out/']),
  t('kotlin', 'Kotlin', 'lang', ['*.class', '*.jar', '*.kotlin_module', '.kotlin/', 'out/', 'build/']),
  t('gradle', 'Gradle', 'tool', ['.gradle/', 'build/', '!gradle/wrapper/gradle-wrapper.jar', '!**/src/main/**/build/', '!**/src/test/**/build/', 'local.properties']),
  t('maven', 'Maven', 'tool', ['target/', 'pom.xml.tag', 'pom.xml.releaseBackup', 'pom.xml.versionsBackup', 'release.properties', 'dependency-reduced-pom.xml']),
  t('go', 'Go', 'lang', ['*.exe', '*.exe~', '*.dll', '*.so', '*.dylib', '*.test', '*.out', 'vendor/', 'go.work', 'bin/']),
  t('rust', 'Rust', 'lang', ['target/', '**/*.rs.bk', '*.pdb']),
  t('dotnet', '.NET / C#', 'lang', [
    'bin/', 'obj/', '[Dd]ebug/', '[Rr]elease/', '*.user', '*.suo', '*.userprefs', '.vs/', '*.nupkg', 'packages/', 'TestResults/', 'project.lock.json',
  ]),
  t('php', 'PHP', 'lang', ['vendor/', '.phpunit.result.cache', '.php-cs-fixer.cache', 'composer.phar', '.env']),
  t('laravel', 'Laravel', 'framework', [
    '/vendor/', '/node_modules/', '/public/build/', '/public/hot', '/public/storage', '/storage/*.key', '/storage/logs/*', '.env', '.env.backup', 'Homestead.json', 'Homestead.yaml',
  ]),
  t('ruby', 'Ruby', 'lang', ['*.gem', '*.rbc', '.bundle/', 'vendor/bundle/', '.byebug_history', 'coverage/', '.rspec_status']),
  t('rails', 'Ruby on Rails', 'framework', ['/log/*', '/tmp/*', '!/log/.keep', '!/tmp/.keep', '/storage/*', '/public/assets', '/config/master.key', '.env']),
  t('swift', 'Swift / Xcode', 'lang', ['.build/', 'xcuserdata/', 'DerivedData/', '*.xcworkspace/xcuserdata/', '*.xccheckout', '*.moved-aside', '*.hmap', '*.ipa', 'Pods/', 'Carthage/Build/']),
  t('c-cpp', 'C / C++', 'lang', ['*.o', '*.obj', '*.a', '*.lib', '*.so', '*.dll', '*.dylib', '*.exe', '*.out', '*.gch', '*.pch', 'build/', 'cmake-build-*/', 'CMakeCache.txt', 'CMakeFiles/']),
  t('dart', 'Dart / Flutter', 'lang', ['.dart_tool/', '.packages', '.pub-cache/', '.pub/', 'build/', '.flutter-plugins', '.flutter-plugins-dependencies', 'pubspec.lock']),
  t('terraform', 'Terraform', 'tool', ['.terraform/', '*.tfstate', '*.tfstate.*', 'crash.log', '*.tfvars', '*.tfvars.json', 'override.tf', 'override.tf.json', '.terraformrc']),
  t('angular', 'Angular', 'framework', ['/dist/', '/tmp/', '/out-tsc/', '/.angular/', '/.sass-cache/', '/connect.lock', '/libpeerconnection.log', 'testem.log', '/typings/']),
  t('react', 'React', 'framework', ['/build/', '/coverage/', '.eslintcache', '.cache/', 'npm-debug.log*', 'yarn-debug.log*', 'yarn-error.log*']),
  t('vue', 'Vue', 'framework', ['/dist/', '/node_modules/', '*.local', '/tests/e2e/videos/', '/tests/e2e/screenshots/', 'npm-debug.log*']),
  t('nextjs', 'Next.js', 'framework', ['/.next/', '/out/', 'next-env.d.ts', '/coverage/', '.vercel']),
  t('nuxt', 'Nuxt', 'framework', ['.nuxt/', '.output/', '.nitro/', '.cache/', 'dist/']),
  t('svelte', 'SvelteKit', 'framework', ['.svelte-kit/', 'build/', '.vercel/', '.netlify/', 'vite.config.js.timestamp-*', 'vite.config.ts.timestamp-*']),
  t('django', 'Django', 'framework', ['*.log', 'db.sqlite3', 'db.sqlite3-journal', 'media/', 'staticfiles/', 'local_settings.py']),
  t('unity', 'Unity', 'tool', ['/[Ll]ibrary/', '/[Tt]emp/', '/[Oo]bj/', '/[Bb]uild/', '/[Bb]uilds/', '/[Ll]ogs/', '/[Uu]ser[Ss]ettings/', '/.vs/', '*.csproj', '*.sln', '*.pidb.meta']),
  t('docker', 'Docker', 'tool', ['.docker/', 'docker-compose.override.yml', '*.env.docker', '.dockerignore.local']),
  t('jetbrains', 'JetBrains (IntelliJ, WebStorm, PyCharm)', 'editor', ['.idea/', '*.iml', '*.ipr', '*.iws', 'out/', 'cmake-build-*/']),
  t('vscode', 'Visual Studio Code', 'editor', ['.vscode/*', '!.vscode/settings.json', '!.vscode/tasks.json', '!.vscode/launch.json', '!.vscode/extensions.json', '*.code-workspace']),
  t('visualstudio', 'Visual Studio', 'editor', ['.vs/', '*.suo', '*.user', '*.userosscache', '*.sln.docstates', '_ReSharper*/', '*.DotSettings.user']),
  t('vim', 'Vim', 'editor', ['[._]*.s[a-v][a-z]', '[._]*.sw[a-p]', '[._]s[a-rt-v][a-z]', '[._]ss[a-gi-z]', '[._]sw[a-p]', 'Session.vim', '.netrwhist', '*~']),
  t('emacs', 'Emacs', 'editor', ['*~', '\\#*\\#', '.\\#*', '.emacs.desktop', '.emacs.desktop.lock', 'auto-save-list', 'tramp', '*_flymake.*']),
  t('sublime', 'Sublime Text', 'editor', ['*.sublime-workspace', '*.sublime-project.bak', 'sftp-config.json']),
  t('eclipse', 'Eclipse', 'editor', ['.classpath', '.project', '.settings/', '.metadata/', 'bin/', 'tmp/', '*.tmp', '*.bak', '.recommenders/']),
  t('macos', 'macOS', 'os', ['.DS_Store', '.AppleDouble', '.LSOverride', '._*', '.Spotlight-V100', '.Trashes', '.fseventsd', '.TemporaryItems', 'Icon\\r']),
  t('windows', 'Windows', 'os', ['Thumbs.db', 'ehthumbs.db', 'Desktop.ini', '$RECYCLE.BIN/', '*.lnk', '*.stackdump']),
  t('linux', 'Linux', 'os', ['*~', '.fuse_hidden*', '.directory', '.Trash-*', '.nfs*']),
];

const byId = new Map(GIG_TEMPLATES.map((x) => [x.id, x]));

export const isTemplateId = (id: string): boolean => byId.has(id);

export interface MergeResult {
  /** Testo del `.gitignore`. */
  text: string;
  /** Righe omesse perché già presenti in una sezione precedente. */
  duplicates: number;
  /** Numero di sezioni scritte. */
  sections: number;
}

/**
 * Unisce i modelli scelti (nell'ordine del catalogo, qualunque sia l'ordine di selezione) in un solo testo,
 * con un'intestazione per sezione e senza righe duplicate. Id sconosciuti o ripetuti vengono ignorati.
 * Le voci personali (`extra`) vanno in coda, anch'esse senza duplicati.
 */
export function mergeGitignore(ids: readonly string[], extra = ''): MergeResult {
  const wanted = new Set(ids);
  const seen = new Set<string>();
  const blocks: string[] = [];
  let duplicates = 0;
  const addSection = (title: string, lines: readonly string[]): void => {
    const kept: string[] = [];
    for (const raw of lines) {
      const line = raw.replace(/\s+$/, '');
      if (line === '') continue;
      if (seen.has(line)) {
        duplicates++;
        continue;
      }
      seen.add(line);
      kept.push(line);
    }
    if (kept.length > 0) blocks.push(`# ${title}\n${kept.join('\n')}`);
  };
  for (const tpl of GIG_TEMPLATES) {
    if (wanted.has(tpl.id)) addSection(tpl.name, tpl.lines);
  }
  if (extra.trim() !== '') addSection('Custom', extra.split(/\r?\n/));
  const sections = blocks.length;
  return { text: sections === 0 ? '' : blocks.join('\n\n') + '\n', duplicates, sections };
}

export type IndentStyle = 'space' | 'tab';
export type EndOfLine = 'lf' | 'crlf' | 'cr';
export type Charset = 'utf-8' | 'utf-8-bom' | 'latin1' | 'utf-16be' | 'utf-16le';

export interface EditorConfigOptions {
  root: boolean;
  indentStyle: IndentStyle;
  /** 1-16; con `tab` è la larghezza di visualizzazione. */
  indentSize: number;
  endOfLine: EndOfLine;
  charset: Charset;
  trimTrailing: boolean;
  finalNewline: boolean;
  /** Nei file Markdown gli spazi a fine riga sono significativi (a capo forzato): li esclude dalla pulizia. */
  markdownKeepSpaces: boolean;
  /** Makefile vogliono sempre il tab. */
  makefileTabs: boolean;
}

export const DEFAULT_EDITORCONFIG: EditorConfigOptions = {
  root: true, indentStyle: 'space', indentSize: 2, endOfLine: 'lf', charset: 'utf-8',
  trimTrailing: true, finalNewline: true, markdownKeepSpaces: true, makefileTabs: false,
};

export const clampIndent = (n: number): number => (Number.isFinite(n) ? Math.min(16, Math.max(1, Math.round(n))) : 2);

/** Testo del `.editorconfig` per le impostazioni date. */
export function buildEditorConfig(o: EditorConfigOptions): string {
  const size = clampIndent(o.indentSize);
  const lines: string[] = [];
  if (o.root) lines.push('root = true', '');
  lines.push('[*]', `indent_style = ${o.indentStyle}`, `indent_size = ${size}`);
  if (o.indentStyle === 'tab') lines.push(`tab_width = ${size}`);
  lines.push(`end_of_line = ${o.endOfLine}`, `charset = ${o.charset}`);
  lines.push(`trim_trailing_whitespace = ${o.trimTrailing}`, `insert_final_newline = ${o.finalNewline}`);
  if (o.markdownKeepSpaces && o.trimTrailing) lines.push('', '[*.md]', 'trim_trailing_whitespace = false');
  if (o.makefileTabs && o.indentStyle !== 'tab') lines.push('', '[Makefile]', 'indent_style = tab');
  return lines.join('\n') + '\n';
}
