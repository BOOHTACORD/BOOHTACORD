#!/bin/sh
set -eu

root="${1:?screen-preview directory required}"
case "$root" in /*) ;; *) exit 1 ;; esac
[ "$root" != "/" ] && [ ! -L "$root" ]
mkdir -p "$root"
[ "$(readlink -f "$root")" = "$root" ]
chmod 0777 "$root"

is_generation_directory() {
  [ -d "$1" ] && [ ! -L "$1" ] &&
    printf '%s\n' "${1##*/}" | grep -Eq '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
}

repair() {
  # Only an exact, real directory of the private preview layout is eligible.
  # The API can legitimately retire it while storage initialization is running.
  if ! chmod 0777 "$1"; then
    [ ! -e "$1" ] && [ ! -L "$1" ] || return 1
  fi
}

for lease in "$root"/*; do
  is_generation_directory "$lease" || continue
  repair "$lease"
  for generation in "$lease"/*; do
    is_generation_directory "$generation" || continue
    repair "$generation"
  done
done
