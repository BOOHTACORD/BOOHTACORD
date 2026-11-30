// Copyright 2024 LiveKit, Inc.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

/// Preserve opaque ICE credentials in their original session or media section.
/// If section ownership changes, use the original SDP rather than guessing.
String preserveIceCredentials(String original, String transformed) {
  final boundary = RegExp(r'(?=^m=)', multiLine: true);
  final pattern = RegExp(r'^a=ice-(ufrag|pwd):([^\r\n]*)', multiLine: true);
  final mediaType = RegExp(r'^m=([^ ]+)', multiLine: true);
  final before = original.split(boundary);
  final after = transformed.split(boundary);
  if (before.length != after.length) return original;
  final output = <String>[];
  for (var section = 0; section < before.length; section++) {
    if (mediaType.firstMatch(before[section])?.group(1) != mediaType.firstMatch(after[section])?.group(1)) {
      return original;
    }
    final values = <String, List<String>>{'ufrag': [], 'pwd': []};
    final counts = <String, int>{'ufrag': 0, 'pwd': 0};
    for (final match in pattern.allMatches(before[section])) {
      values[match.group(1)]!.add(match.group(2)!);
    }
    for (final match in pattern.allMatches(after[section])) {
      final key = match.group(1)!;
      counts[key] = counts[key]! + 1;
    }
    if (values.keys.any((key) => values[key]!.length != counts[key])) {
      return original;
    }
    final next = <String, int>{'ufrag': 0, 'pwd': 0};
    output.add(
      after[section].replaceAllMapped(pattern, (match) {
        final key = match.group(1)!;
        final value = values[key]![next[key]!];
        next[key] = next[key]! + 1;
        return 'a=ice-$key:$value';
      }),
    );
  }
  return output.join();
}
