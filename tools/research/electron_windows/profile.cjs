const fs = require('node:fs');
const path = require('node:path');
const APPLICATION = 'ru.boohtacord.electron880.research';

function openProfile(base, name) {
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(name)) {
    throw new Error('Research profile name required');
  }
  fs.mkdirSync(base, { recursive: true });
  const owner = fs.realpathSync(base);
  const directory = path.join(owner, name);
  if (fs.existsSync(directory) && (fs.lstatSync(directory).isSymbolicLink() ||
      !fs.lstatSync(directory).isDirectory() || fs.realpathSync(directory) !== directory)) {
    throw new Error('Research profile must be an owned directory');
  }
  fs.mkdirSync(directory, { recursive: true });
  const marker = path.join(directory, 'research-identity.json');
  const identity = { application: APPLICATION, schema_version: 1, profile: name };
  if (fs.readdirSync(directory).length === 0) {
    fs.writeFileSync(marker, JSON.stringify(identity), { flag: 'wx' });
  } else {
    if (!fs.existsSync(marker) || fs.lstatSync(marker).isSymbolicLink() ||
        !fs.lstatSync(marker).isFile() || JSON.stringify(JSON.parse(fs.readFileSync(marker, 'utf8'))) !== JSON.stringify(identity)) {
      throw new Error('Preserving unknown profile contents');
    }
  }
  return directory;
}

module.exports = { openProfile, APPLICATION };
