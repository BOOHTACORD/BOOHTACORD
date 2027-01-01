"""Resolve the actual install behind copied jobs in a partial Actions rerun."""
from datetime import datetime
import re


class EvidenceError(ValueError):
    """Fixed diagnostic codes safe to include in public promotion traces."""


def check(condition, code):
    if not condition:
        raise EvidenceError(code)


def timestamp(value):
    try:
        result = datetime.fromisoformat(value)
    except (TypeError, ValueError):
        raise EvidenceError('invalid_install_timestamp') from None
    check(result.tzinfo is not None, 'invalid_install_timestamp')
    return result


def successful(run, jobs):
    installed = [job for job in jobs if job.get('name') == 'install']
    check(len(installed) == 1, 'missing_or_ambiguous_install')
    job = installed[0]
    check(job.get('status') == 'completed' and job.get('conclusion') == 'success', 'unsuccessful_install')
    check(type(job.get('id')) is int and job['id'] > 0 and type(job.get('run_id')) is int
          and job['run_id'] == run['id'] and job.get('head_sha') == run['head_sha'], 'foreign_install')
    check(type(job.get('run_attempt')) is int and type(run.get('run_attempt')) is int
          and 0 < job['run_attempt'] <= run['run_attempt'], 'invalid_install_attempt')
    check(timestamp(job.get('started_at')) <= timestamp(job.get('completed_at'))
          <= timestamp(run.get('updated_at')), 'invalid_install_window')
    return job


def resolve(api, run, jobs, rows):
    job = successful(run, jobs)
    start, finish = timestamp(job['started_at']), timestamp(job['completed_at'])
    # GitHub assigns a new ID and attempt to a copied job, retaining its exact
    # execution interval. Only an upload made inside that interval is eligible.
    matches = []
    for row in rows:
        match = re.fullmatch(f'delivery-{run["id"]}-([1-9][0-9]*)', row.get('name', ''))
        if match and start <= timestamp(row.get('created_at')) <= finish:
            matches.append((row, int(match[1])))
    check(len(matches) == 1, 'missing_or_ambiguous_install_receipt')
    row, attempt = matches[0]
    check(sum(item.get('name') == row['name'] for item in rows) == 1, 'duplicate_install_receipt')
    check(attempt <= job['run_attempt'], 'invalid_install_attempt')
    if attempt == run['run_attempt']:
        check(timestamp(run.get('run_started_at')) <= start, 'invalid_install_window')
        return row, job

    check(finish <= timestamp(run.get('run_started_at')), 'stale_install_receipt')
    path = f'/actions/runs/{run["id"]}/attempts/{attempt}'
    original = api.read(path)
    check(all(original.get(key) == run[key] for key in ('id', 'head_sha', 'head_branch', 'path', 'event'))
          and original.get('status') == 'completed' and original.get('run_attempt') == attempt
          and original.get('repository', {}).get('id') == run['repository']['id'], 'foreign_install_attempt')
    check(timestamp(original.get('run_started_at')) <= start <= finish
          <= timestamp(original.get('updated_at')), 'invalid_install_window')
    history = api.read(path + '/jobs?per_page=100')
    check(history['total_count'] == len(history['jobs']) <= 100, 'truncated_install_jobs')
    actual = successful(original, history['jobs'])
    check(actual['run_attempt'] == attempt and timestamp(actual['started_at']) == start
          and timestamp(actual['completed_at']) == finish, 'different_install_job')
    return row, actual
