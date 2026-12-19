#!/bin/sh
set -eu

script="${1:?screen-preview storage init script required}"
root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT
lease="$root/11111111-1111-4111-8111-111111111111"
generation="$lease/22222222-2222-4222-8222-222222222222"
foreign="$root/foreign"
mkdir -p "$generation" "$foreign"
printf '%s' 'fixture-frame' > "$generation/frame.jpg"
chmod 0700 "$root" "$lease" "$foreign"
chmod 0755 "$generation"
chmod 0600 "$generation/frame.jpg"
ln -s "$foreign" "$lease/44444444-4444-4444-8444-444444444444"
ln -s "$foreign" "$root/55555555-5555-4555-8555-555555555555"
mkdir "$lease/unrelated"
chmod 0700 "$lease/unrelated"
owner="$(id -u)"
if [ "$owner" = 0 ]; then
    owner=1001
    chown "$owner:0" "$generation" "$generation/frame.jpg"
fi

sh "$script" "$root"
test "$(stat -c '%a' "$root")" = 777
test "$(stat -c '%a' "$lease")" = 777
test "$(stat -c '%a' "$generation")" = 777
test "$(stat -c '%a' "$foreign")" = 700
test "$(stat -c '%a' "$lease/unrelated")" = 700
test "$(stat -c '%a' "$generation/frame.jpg")" = 600
test "$(cat "$generation/frame.jpg")" = fixture-frame
test "$(stat -c '%u' "$generation")" = "$owner"
test -L "$lease/44444444-4444-4444-8444-444444444444"
test -L "$root/55555555-5555-4555-8555-555555555555"
sh "$script" "$root"
test "$(stat -c '%a' "$generation")" = 777
printf '%s\n' 'preview storage bounded permission repair PASS'
