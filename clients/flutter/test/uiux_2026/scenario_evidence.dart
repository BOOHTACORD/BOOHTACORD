part of 'capture_support.dart';

final _source = (Process.runSync('git', ['rev-parse', 'HEAD']).stdout as String)
    .trim();

final _sourceDirty =
    (Process.runSync('git', [
              'status',
              '--porcelain',
              '--',
              'lib',
              'test/uiux_2026',
            ]).stdout
            as String)
        .trim()
        .isNotEmpty;

Future<void> _publish(
  CaptureScenario flow,
  String id,
  String expected,
  String verdict,
) async {
  final env = Platform.environment;
  final directory = Directory(env['BOOHTACORD_VISUAL_CAPTURE_DIR']!)
    ..createSync(recursive: true);
  final tester = flow.tester;
  final dpr = tester.view.devicePixelRatio;
  final size = tester.view.physicalSize / dpr;
  final hosted = env['GITHUB_ACTIONS'] == 'true';
  if (!RegExp(r'^[0-9a-f]{40}$').hasMatch(_source) ||
      (hosted && env['GITHUB_SHA'] != _source)) {
    throw StateError('Invalid Flutter fixture source');
  }
  List<int> encode(Object value) => utf8.encode(jsonEncode(value));
  final fields = {'checkpoint': id, 'source_revision': _source};
  final parts = <String, List<int>>{
    'actions.json': encode({
      ...fields,
      'actions': flow._steps,
      'wait': verdict,
    }),
    'semantics.json': encode({...fields, 'nodes': _tree(tester)}),
    'png': await _png(tester, flow.boundary, dpr),
  };
  final manifest = {
    ...fields,
    'scenario': id.split('-')[1],
    'scenario_version': 1,
    'source_dirty': _sourceDirty,
    'fixture_revision': 'synthetic-v1',
    'level': 'widget-fixture',
    'native_runtime': 'NOT_RUN',
    'platform': Theme.of(tester.element(find.byType(Scaffold).first))
        .platform
        .name,
    'viewport': [size.width.toInt(), size.height.toInt()],
    'dpr': dpr,
    'text_scale': flow.scale,
    'expected': expected,
    'observed': verdict == 'PASS' ? expected : flow.lastState,
    'verdict': verdict,
    'run_id': hosted ? env['GITHUB_RUN_ID'] : null,
    'run_attempt': hosted ? env['GITHUB_RUN_ATTEMPT'] : null,
    'namespace': hosted ? env['FLUTTER_EVIDENCE_NAMESPACE'] : null,
    'digests': {
      for (final entry in parts.entries)
        entry.key: sha256.convert(entry.value).toString(),
    },
  };
  // Commit the manifest last. Consumers reject a partial checkpoint.
  parts['manifest.json'] = encode(manifest);
  final staging = directory.createTempSync('.checkpoint-');
  final published = <File>[];
  try {
    for (final entry in parts.entries) {
      File('${staging.path}/$id.${entry.key}')
          .writeAsBytesSync(entry.value, flush: true);
    }
    for (final suffix in parts.keys) {
      final path = '${directory.path}/$id.$suffix';
      if (File(path).existsSync()) throw StateError('Duplicate checkpoint $id');
      published.add(File('${staging.path}/$id.$suffix').renameSync(path));
    }
  } catch (_) {
    for (final file in published) {
      file.deleteSync();
    }
    rethrow;
  } finally {
    staging.deleteSync(recursive: true);
  }
}
