"""Fixed retention floor and exact release-owned image eligibility."""
import re
from tools.release.bundle.manifest import require, WORKER


def retained(rows,current,previous,referenced,keep=10):
    require(type(keep) is int and keep>=10,'Keep at least ten releases')
    known={r['revision'] for r in rows}
    require(current in known and previous in known,'Current and rollback signed manifests are required')
    return {r['revision'] for r in sorted(rows,key=lambda r:(r['time'],r['revision']),reverse=True)[:keep]}|{current,previous}|set(referenced)


def reference(service,digest):
    require(service in ('api', 'web', WORKER) and re.fullmatch('sha256:[a-f0-9]{64}',digest),'Invalid release image')
    return 'voice-platform-'+service+'@'+digest


def references(row):
    return {reference(service, component['index_digest'])
            for service, component in row['manifest']['components'].items()}


def complete(rows, keep, images):
    for row in rows:
        if row['revision'] not in keep:
            continue
        expected = {component['archive'] for component in row['manifest']['components'].values()}
        require({path.name for path, *_ in row['archives']} == expected,
                'A retained release archive is unavailable')
        require(references(row) <= images.keys(), 'A retained release image is unavailable')


def running_source(items, service):
    active = [item for item in items if item['project'] == 'voice-platform'
              and item['service'] == service and item['status'] == 'running']
    require(len(active) == 1 and re.fullmatch('[a-f0-9]{40}', active[0]['revision'] or ''),
            'One source-labelled running service is required')
    return active[0]['revision']


def image_candidates(rows, keep, images, in_use):
    protected_refs, obsolete = set(), set()
    for row in rows:
        target = protected_refs if row['revision'] in keep else obsolete
        target.update(references(row))
    protected = set(in_use) | {images[ref] for ref in protected_refs if ref in images}
    digests = {ref.split('@')[1] for ref in protected_refs}
    return sorted(ref for ref in obsolete if ref in images and images[ref] not in protected
                  and ref.split('@')[1] not in digests)
