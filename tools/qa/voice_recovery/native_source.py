"""Compare native build inputs when a local bridge uses another checkout."""
import hashlib
import os
from pathlib import Path
import re
import subprocess


def read_git(root, *args):
    root = Path(root).resolve()
    env = dict(os.environ, GIT_OPTIONAL_LOCKS='0')
    env.pop('GIT_DIR', None); env.pop('GIT_WORK_TREE', None)
    marker = root/'.git'
    if os.name != 'nt' and marker.is_file():
        match = re.fullmatch(r'gitdir: ([A-Za-z]):[/\\]([^\r\n]+)\s*', marker.read_text().strip())
        if match:
            env['GIT_DIR'] = '/mnt/'+match[1].lower()+'/'+match[2].replace('\\', '/')
            env['GIT_WORK_TREE'] = str(root)
    return subprocess.check_output(['git', '-C', str(root), *args], env=env)


def remove_bridge_generated(root):
    root = Path(root).resolve()
    name = 'clients/flutter/android/app/src/main/java/io/flutter/plugins/GeneratedPluginRegistrant.java'
    path = root/name
    if not path.exists() and not path.is_symlink(): return
    tracked = read_git(root, 'ls-files', '--cached', '--', name)
    if (tracked or path.is_symlink() or not path.is_file() or
            not path.resolve().is_relative_to(root) or
            'Generated file' not in path.read_text(encoding='utf-8')[:200]):
        raise ValueError('Preserving tracked or unknown generated native source')
    path.unlink()


def digest(path):
    data = path.read_bytes()
    if b'\0' not in data: data = data.replace(b'\r\n', b'\n')
    return hashlib.sha256(data).hexdigest()


def native_alignment(root, native_root):
    root, native_root = Path(root), Path(native_root)
    def names_at(directory):
        names = read_git(directory, 'ls-files', '--cached', '--others', '--exclude-standard', '-z').decode().split('\0')
        return {p for p in names if p.startswith('clients/flutter/')}
    expected, actual = names_at(root), names_at(native_root)
    if expected != actual: raise ValueError('Native bridge source differs: native file inventories differ')
    names = sorted(expected)
    mismatched = [p for p in names if not (native_root/p).is_file()
                  or digest(root/p) != digest(native_root/p)]
    if mismatched: raise ValueError('Native bridge source differs: '+', '.join(mismatched[:4]))
    fingerprint = hashlib.sha256()
    for p in names: fingerprint.update((p+'\0'+digest(root/p)+'\n').encode())
    return {'status': 'PASS', 'files': len(names), 'sha256': fingerprint.hexdigest(),
            'scope': 'Tracked and nonignored native inputs; text newlines normalized; SDK/build cache excluded.'}
