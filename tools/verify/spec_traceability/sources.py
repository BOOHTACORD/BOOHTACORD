"""Read only repository-contained normative sources and resolve their links."""
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit


def repository_path(root, name):
    if not isinstance(name, str) or not name or '\\' in name or ':' in name:
        raise ValueError('Source must be repository-relative')
    root = root.resolve()
    path = (root / name).resolve()
    if Path(name).is_absolute() or not path.is_relative_to(root):
        raise ValueError('Source must be repository-relative')
    return path


def text(root, name):
    path = repository_path(root, name)
    if not path.is_file():
        raise ValueError(f'Missing mandatory source: {name}')
    content = path.read_text(encoding='utf-8-sig')
    if not content.strip():
        raise ValueError(f'Empty mandatory source: {name}')
    return content


def fragments(content):
    result, counts = set(), {}
    for heading in re.findall(r'^#{1,6}\s+(.+?)\s*#*$', content, re.M):
        slug = ''.join(char for char in heading.lower() if char.isalnum() or char in ' _-').replace(' ', '-')
        count = counts.get(slug, 0)
        result.add(f'{slug}-{count}' if count else slug)
        counts[slug] = count + 1
    result.update(re.findall(r'<a\s+(?:id|name)=[\'"]([^\'"]+)[\'"]', content))
    return result


def links(root, name, content):
    for reference in re.findall(r'(?<!!)\[[^\]]+\]\(([^\s)]+)\)', content):
        parsed = urlsplit(reference)
        if parsed.scheme in ('http', 'https', 'mailto'):
            continue
        if parsed.scheme or parsed.netloc or parsed.path.startswith('/'):
            raise ValueError(f'Non-repository normative reference in {name}: {reference}')
        relative = (Path(name).parent / unquote(parsed.path)).as_posix() if parsed.path else name
        path = repository_path(root, relative)
        if not path.exists():
            raise ValueError(f'Unresolved normative reference in {name}: {reference}')
        if parsed.fragment and (not path.is_file() or unquote(parsed.fragment) not in
                                fragments(path.read_text(encoding='utf-8-sig'))):
            raise ValueError(f'Unresolved normative fragment in {name}: {reference}')
