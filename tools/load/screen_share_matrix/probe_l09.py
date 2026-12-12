"""Run the three L09 laboratory repetitions using owned local Docker resources."""
import argparse
import json
import time
import uuid
from pathlib import Path

from tools.load.screen_share_matrix.l09_runtime.controller import run_browser
from tools.load.screen_share_matrix.l09_runtime.images import fixture_images
from tools.load.screen_share_matrix.l09_runtime.lab import media_lab
from tools.load.screen_share_matrix.l09_runtime.resources import watch_resources
from tools.load.screen_share_matrix.l09_schedule import build_scenario
from tools.load.screen_share_matrix.planner import load_catalog, plan_profile
from tools.qa.local_features.source_identity import source_identity

ROOT = Path(__file__).resolve().parents[3]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repeats', type=int, choices=range(1, 4), default=3,
                        help='use fewer repetitions for diagnosis; full local L09 requires all three')
    args = parser.parse_args()
    before = source_identity(ROOT)
    catalog = load_catalog()
    plan = plan_profile(catalog, 'L09')
    scenario = build_scenario(plan)
    run_id = uuid.uuid4().hex[:12]
    directory = ROOT / '.out' / 'screen-matrix-l09' / run_id
    directory.mkdir(parents=True)
    (directory / 'plan.json').write_text(json.dumps(plan, indent=2) + '\n', encoding='utf-8')
    receipt = {'profile': 'L09', 'runId': run_id, 'source': before, 'outcome': 'FAIL',
               'requestedRepetitions': args.repeats, 'declaredRepetitions': scenario.repeats,
               'completedRepetitions': [], 'scope': 'Local synthetic Chromium media; production and hardware NOT_RUN'}
    try:
        with fixture_images(ROOT, directory, run_id) as images:
            receipt.update(browserImage=images.browser, netemImage=images.netem,
                           sourceArchiveSha256=images.source_sha256)
            for repeat in range(1, args.repeats + 1):
                if source_identity(ROOT) != before:
                    raise RuntimeError('Source changed before L09 repetition')
                run = directory / f'repetition-{repeat}.jsonl'
                started = time.monotonic()
                resources = directory / f'repetition-{repeat}-resources.jsonl'
                with media_lab(images) as lab, watch_resources(lab, resources):
                    run_browser(lab, scenario, plan, run)
                if source_identity(ROOT) != before:
                    raise RuntimeError('Source changed during L09 repetition')
                receipt['completedRepetitions'].append({
                    'number': repeat, 'seconds': round(time.monotonic() - started, 3),
                    'report': run.name, 'resourceReport': resources.name, 'ownedResourcesRemoved': True,
                })
                print(f'L09 repetition {repeat}/{args.repeats} verified', flush=True)
        receipt['outcome'] = 'LOCAL_PHASES_PASS' if args.repeats == scenario.repeats else 'SCOPED_REPETITIONS_PASS'
    finally:
        after = source_identity(ROOT)
        receipt['sourceStable'] = before == after
        if not receipt['sourceStable']:
            receipt['outcome'] = 'FAIL'
        (directory / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n', encoding='utf-8')
    return int(receipt['outcome'] == 'FAIL')


if __name__ == '__main__':
    raise SystemExit(main())
