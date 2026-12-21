"""Apply the exact project cadence patch to its pinned Windows SDK sources."""
import hashlib
from pathlib import Path
import shutil
import subprocess

CORE_PATCHES = (
    "custom_audio_source_m150.patch",
    "add_libwebrtc_build_target.patch",
    "allow_176k4_192k_shared_mode_formats.patch",
)
WRAPPER_INPUTS = ("include", "src", "patches", "test", "BUILD.gn", "LICENSE")


def call(*args, cwd, env=None):
    subprocess.run([str(x) for x in args], cwd=cwd, env=env, check=True)


def output(*args, cwd, env=None):
    return subprocess.check_output([str(x) for x in args], cwd=cwd, env=env)


def pin(directory, revision):
    actual = output("git", "rev-parse", "HEAD", cwd=directory).decode().strip()
    if actual != revision:
        raise ValueError(f"SDK source revision mismatch: {directory.name}")


def apply_wrapper(wrapper, patch, expected_digest):
    payload = patch.read_bytes()
    if hashlib.sha256(payload).hexdigest() != expected_digest:
        raise ValueError("SDK capture cadence patch digest differs from recipe")
    if not output("git", "status", "--porcelain", cwd=wrapper):
        call("git", "apply", "--check", patch, cwd=wrapper)
        call("git", "apply", "--index", patch, cwd=wrapper)
    if output("git", "diff", "HEAD", "--binary", cwd=wrapper) != payload:
        raise ValueError("Wrapper changes differ from the sole authorized patch")


def verify_copies(source, target):
    for name in WRAPPER_INPUTS:
        left, right = source / name, target / name
        entries = [left] if left.is_file() else sorted(left.rglob("*"))
        for item in entries:
            if not item.is_file():
                continue
            copy = right if left.is_file() else right / item.relative_to(left)
            if not copy.is_file() or item.read_bytes() != copy.read_bytes():
                raise ValueError(f"WebRTC wrapper input differs: {name}")


def prepare_core(source, wrapper, expected_diff):
    target = source / "libwebrtc"
    if not target.exists():
        target.mkdir()
        for name in WRAPPER_INPUTS:
            left, right = wrapper / name, target / name
            if left.is_dir():
                shutil.copytree(left, right)
            else:
                shutil.copyfile(left, right)
        for name in CORE_PATCHES:
            patch = target / "patches" / name
            call("git", "apply", "--check", patch, cwd=source)
            call("git", "apply", patch, cwd=source)
    verify_copies(wrapper, target)
    for name in CORE_PATCHES:
        call("git", "apply", "--reverse", "--check", target / "patches" / name,
             cwd=source)
    actual = output("git", "diff", "HEAD", "--binary", cwd=source)
    if hashlib.sha256(actual).hexdigest() != expected_diff:
        raise ValueError("Core checkout differs from the reviewed build patch diff")


def refresh_lastchange(source, python):
    # The pinned fork commit has no upstream Change-Id footer; the default
    # Chromium hook therefore reports epoch zero on a shallow checkout.
    # Select the actual pinned HEAD via the supported lastchange filter.
    lastchange = source / "build/util/LASTCHANGE"
    call(python, source / "build/util/lastchange.py", "--filter=.*",
         "--source-dir", source, "--output", lastchange, cwd=source)
    timestamp = output("git", "show", "-s", "--format=%ct", "HEAD",
                       cwd=source).decode().strip()
    if lastchange.with_suffix(".committime").read_text().strip() != timestamp:
        raise ValueError("Generated build timestamp differs from pinned core revision")
