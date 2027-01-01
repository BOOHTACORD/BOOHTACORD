#!/bin/sh
set -eu
qa_root=$(CDPATH= cd -- "$(dirname -- "$0")/../../.." && pwd)
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export FLUTTER_ROOT="${FLUTTER_ROOT:-/opt/homebrew/share/flutter}"
# In Git Bash, drive letters must not become PATH separators. Preserve the
# original variables for Windows tools that expect native SDK paths.
sdk_path() {
    if command -v cygpath >/dev/null 2>&1; then
        cygpath -u "$1"
    else
        printf '%s\n' "$1"
    fi
}
android_path=$(sdk_path "$ANDROID_HOME")
export PATH="$(sdk_path "$FLUTTER_ROOT")/bin:$(sdk_path "$JAVA_HOME")/bin:$android_path/platform-tools:$android_path/emulator:/opt/homebrew/bin:$PATH"
export DOCKER_CONTEXT="${DOCKER_CONTEXT:-colima-boohtacord-qa}"
cd "$qa_root"
exec python3 -m tools.qa.local_features.run "$@"
