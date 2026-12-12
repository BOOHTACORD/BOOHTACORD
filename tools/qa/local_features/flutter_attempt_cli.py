"""Host Flutter test attempt CLI for the Issue #879 defect workflow.

Run with: python -m tools.qa.local_features.flutter_attempt_cli

Exit codes: 0 GREEN, 1 valid RED, 2 argparse usage, 3 rejected input,
4 infrastructure failure.
"""

import argparse
import json
import sys

from .flutter_attempt_capture import (
    AttemptInfrastructureError,
    AttemptInputError,
    capture_attempt,
)
from .flutter_attempt_verify import AttemptVerificationError, verify_saved_attempt


def _build_parser():
    parser = argparse.ArgumentParser(
        prog="flutter_attempt_cli",
        description=(
            "Capture host Flutter tests for an explicit checkout and declared "
            "platform. Physical device and installed-client checks run separately."
        ),
    )
    parser.add_argument("--checkout", required=True, metavar="PATH",
                        help="Explicit repository checkout root.")
    parser.add_argument("--flutter", required=True, metavar="PATH",
                        help="Explicit Flutter executable to run.")
    parser.add_argument("--app-sha", required=True, metavar="SHA",
                        help="Application commit SHA under test.")
    parser.add_argument("--harness-sha", required=True, metavar="SHA",
                        help="Harness commit SHA.")
    parser.add_argument("--harness-path", action="append", required=True,
                        metavar="REL_PATH",
                        help="Harness path relative to the repository root; repeatable.")
    parser.add_argument("--test", action="append", required=True,
                        metavar="REL_PATH",
                        help="Test path under clients/flutter/test relative to the repository; repeatable.")
    parser.add_argument("--platform", required=True, metavar="NAME",
                        help="Declared platform for the host test run.")
    parser.add_argument("--output-name", required=True, metavar="NAME",
                        help="Output name for the captured attempt artifact.")
    parser.add_argument("--timeout", type=int, default=180,
                        metavar="SECONDS",
                        help="Attempt timeout in seconds (default: 180).")
    parser.add_argument("--verify-saved", action="store_true",
                        help="Re-verify the saved attempt instead of capturing a new one; never runs Flutter.")
    return parser


def main(argv=None):
    args = _build_parser().parse_args(argv)
    try:
        if args.verify_saved:
            result = verify_saved_attempt(
                root=args.checkout,
                output_name=args.output_name,
                app_sha=args.app_sha,
                harness_sha=args.harness_sha,
                harness_paths=args.harness_path,
                selected_paths=args.test,
                platform=args.platform,
            )
            if result["argv"][0] != args.flutter:
                raise AttemptVerificationError(
                    "saved executable differs from the declared flutter path")
        else:
            result = capture_attempt(
                root=args.checkout,
                flutter_executable=args.flutter,
                app_sha=args.app_sha,
                harness_sha=args.harness_sha,
                harness_paths=args.harness_path,
                selected_paths=args.test,
                platform=args.platform,
                output_name=args.output_name,
                timeout=args.timeout,
            )
    except (AttemptInputError, AttemptVerificationError):
        print(json.dumps({"status": "rejected_input"}), file=sys.stderr)
        return 3
    except (AttemptInfrastructureError, OSError):
        print(json.dumps({"status": "infrastructure"}), file=sys.stderr)
        return 4
    print(json.dumps(result, sort_keys=True))
    return result["exit_code"]


if __name__ == "__main__":
    raise SystemExit(main())
