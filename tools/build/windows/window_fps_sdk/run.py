"""Build the pinned Windows SDK from a synced, isolated WebRTC workspace."""
import argparse
import json
import os
from pathlib import Path
import sys
from . import prepare
from .package import package

ROOT = Path(__file__).resolve().parents[4]
RECIPE = Path(__file__).with_name("recipe.json")
PATCH = ROOT / ("clients/flutter/packages/flutter_webrtc/third_party/patches/"
                "windows_window_capture_cadence.patch")


def build(workspace, destination, jobs):
    if sys.platform != "win32":
        raise RuntimeError("The Windows SDK requires a Windows build host")
    recipe = json.loads(RECIPE.read_text(encoding="utf-8"))
    source, wrapper, depot = (workspace / x for x in ("src", "wrapper", "depot_tools"))
    for path, key in ((source, "core_revision"), (wrapper, "wrapper_revision"),
                      (depot, "depot_revision")):
        prepare.pin(path, recipe[key])
    vswhere = Path(os.environ["ProgramFiles(x86)"]) / "Microsoft Visual Studio/Installer/vswhere.exe"
    vs_path = prepare.output(vswhere, "-latest", "-products", "*", "-version", "[17.0,18.0)",
        "-requires", "Microsoft.VisualStudio.Component.VC.Tools.x86.x64", "-property", "installationPath",
        cwd=workspace).decode().strip()
    if not vs_path or not Path(vs_path).is_dir():
        raise ValueError("Visual Studio 2022 C++ BuildTools not found")
    env = dict(os.environ, DEPOT_TOOLS_UPDATE="0", DEPOT_TOOLS_WIN_TOOLCHAIN="0",
               GYP_MSVS_VERSION="2022", GYP_MSVS_OVERRIDE_PATH=vs_path,
               vs2022_install=vs_path, PATH=str(depot) + os.pathsep + os.environ["PATH"])
    if not (workspace / ".gclient_entries").is_file():
        raise ValueError("WebRTC dependencies have not completed gclient sync")
    prepare.call(depot / "gclient.bat", "revinfo", "--actual", cwd=workspace, env=env)
    prepare.apply_wrapper(wrapper, PATCH, recipe["patch_sha256"])
    prepare.prepare_core(source, wrapper, recipe["core_patch_diff_sha256"])
    prepare.refresh_lastchange(source, sys.executable)
    built = source / "out-window-cadence-x64"
    prepare.call(source / "buildtools/win/gn.exe", "gen", built, "--script-executable=" + sys.executable, "--args=" + recipe["gn_args"],
                 cwd=source, env=env)
    prepare.call(source / "third_party/ninja/ninja.exe", "-C", built, "-j", jobs, "libwebrtc",
                 "libwebrtc_cpp_api_unittests", cwd=source, env=env)
    cmake_dir = Path(vs_path) / "Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin"
    test_build = workspace / "window-cadence-test"
    prepare.call(cmake_dir / "cmake.exe", "-S", RECIPE.parent, "-B", test_build,
                 "-G", "Visual Studio 17 2022", "-A", "x64",
                 "-DWINDOW_CADENCE_WRAPPER=" + str(wrapper), cwd=workspace, env=env)
    prepare.call(cmake_dir / "cmake.exe", "--build", test_build, "--config", "Debug",
                 cwd=workspace, env=env)
    prepare.call(cmake_dir / "ctest.exe", "--test-dir", test_build, "-C", "Debug",
                 "--output-on-failure", cwd=workspace, env=env)
    prepare.call(built / "libwebrtc_cpp_api_unittests.exe", cwd=built, env=env)
    package(wrapper, built, destination, recipe)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--jobs", type=int, default=8, choices=range(1, 21))
    args = parser.parse_args()
    build(args.workspace.resolve(), args.output.resolve(), args.jobs)


if __name__ == "__main__":
    main()
