const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '../../..');
const directory = path.join(root, '.out', 'electron880-package');
const relative = path.relative(root, directory);
if (path.isAbsolute(relative) || relative.startsWith('..') || fs.existsSync(directory)) {
  throw new Error('Fresh owned package directory required');
}
const vue = path.join(root, 'clients/web/dist');
if (!fs.existsSync(path.join(vue, 'index.html'))) throw new Error('Build the unchanged Vue application first');
const executable = require('electron');
fs.cpSync(path.dirname(executable), directory, { recursive: true, errorOnExist: true, force: false });
const application = path.join(directory, 'resources', 'app');
fs.mkdirSync(application);
for (const name of ['main.cjs', 'capture.cjs', 'policy.cjs', 'profile.cjs', 'package.json']) {
  fs.copyFileSync(path.join(__dirname, name), path.join(application, name), fs.constants.COPYFILE_EXCL);
}
fs.cpSync(vue, path.join(directory, 'resources', 'vue'), { recursive: true, errorOnExist: true, force: false });
const files = {};
function inventory(folder) {
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const file = path.join(folder, entry.name);
    if (entry.isDirectory()) inventory(file);
    else if (entry.isFile()) files[path.relative(directory, file).replaceAll('\\', '/')] =
      crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
    else throw new Error('Unexpected packaged file type');
  }
}
inventory(directory);
const source = execFileSync('git', ['-c', 'safe.directory=' + root.replaceAll('\\', '/'),
  '-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const manifest = { schema_version: 1, purpose: 'research-only-issue880',
  production_release: false, updates_enabled: false, application: 'ru.boohtacord.electron880.research',
  electron: require('./node_modules/electron/package.json').version, source_revision: source, files };
fs.writeFileSync(path.join(directory, 'research-manifest.json'), JSON.stringify(manifest, null, 2));
console.log('Packaged isolated research runtime and unchanged Vue assets; production_release=false');
