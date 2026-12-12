"""Read-only explanations for the advisory CLI, verified against the observed source.

Each detail is recomputed with the existing selectors (classify and plan.select) using the exact
recorded paths, and is exposed only when the computed gate list or acceptance dict/digest matches
the observation or advice, ignoring only the new explanation key. Missing, mismatched or unreadable
evidence withholds the affected detail as null; recommendations are never turned into status."""
from tools.ci.actual_acceptance.plan import select as plan_select
from tools.ci.select_changes.selection import classify, dependency_map

_CATCH = (OSError, ValueError, KeyError, TypeError)
_MISSING = object()


def ci_identity():
    try:
        return dependency_map()[1]
    except _CATCH:
        return None


def _ci(paths, gates, digest, uncertain=False):
    """Explain classify for the exact paths only when its gate list matches the record."""
    if gates is None or digest is None or paths is _MISSING:
        return None
    try:
        explained = classify(paths, explain=True)
        if (explained['map_sha256'] != digest or explained['uncertain'] != uncertain
                or explained['gates'] != gates):
            return None
        return explained['explanation']
    except _CATCH:
        return None


def _acceptance(paths, expected):
    """Explain plan.select for the exact paths only when the full result matches the record."""
    if expected is None or paths is _MISSING:
        return None
    try:
        explained = plan_select(paths, explain=True)
        stripped = {k: v for k, v in explained.items() if k != 'explanation'}
        if stripped != expected:
            return None
        return explained['explanation']
    except _CATCH:
        return None


def explanations(result, ci_digest):
    """Return verified legacy/proposed explanations; selection and status stay untouched."""
    observation, advice = result['observation'], result['advice']
    paths = observation.get('changed_paths', _MISSING)
    gates = observation.get('legacy_gates')
    uncertain = observation.get('legacy_uncertain', True)
    ci = _ci(paths, gates, ci_digest, uncertain)
    if ci is None and uncertain:
        ci = _ci(None, gates, ci_digest, uncertain)
    legacy = {'ci': ci, 'acceptance': _acceptance(None if uncertain else paths,
                                                   observation.get('actual_acceptance'))}
    if advice.get('mode') == 'conservative':
        proposed = None
    else:
        paths = advice.get('candidate_paths', _MISSING)
        proposed = {'ci': _ci(paths, advice.get('proposed_gates'), ci_digest),
                    'acceptance': _acceptance(paths, advice.get('proposed_acceptance'))}
    return {'legacy': legacy, 'proposed': proposed}
