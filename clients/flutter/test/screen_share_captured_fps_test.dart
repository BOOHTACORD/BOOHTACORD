import 'package:boohtacord_desktop/src/features/screen/metrics/captured_fps.dart';
import 'package:flutter_test/flutter_test.dart';

import 'test_support/capture_source_stats.dart';

void main() {
  test(
    'measures linked source counter delta, never configured or unrelated FPS',
    () {
      final sampler = ScreenCapturedFpsSampler();
      expect(
        sampler.sample(reports(1, 100), 'screen-out', 'layer', null),
        isNull,
      );
      final measured = reports(2, 115);
      measured[1].values.addAll({'width': 1600, 'height': 900});
      expect(sampler.sample(measured, 'screen-out', 'layer', 1000), 15);
      expect((sampler.width, sampler.height), (1600, 900));
      expect(sampler.sample(reports(3, 115), 'screen-out', 'layer', 1000), 0);
      expect((sampler.width, sampler.height), (null, null));
    },
  );

  test('requires unique linked video source and resets on missing or ambiguous rows', () {
    final sampler = ScreenCapturedFpsSampler();
    sampler.sample(reports(1, 100), 'screen-out', 'layer', null);
    expect(
      sampler.sample(
        reports(2, 120, linked: false),
        'screen-out',
        'layer',
        1000,
      ),
      isNull,
    );
    expect(
      sampler.sample(reports(3, 140), 'screen-out', 'layer', 1000),
      isNull,
    );
    expect(
      sampler.sample(
        reports(4, 160, duplicate: true),
        'screen-out',
        'layer',
        1000,
      ),
      isNull,
    );
    expect(
      sampler.sample(
        reports(5, 180, kind: 'audio'),
        'screen-out',
        'layer',
        1000,
      ),
      isNull,
    );
    expect(
      sampler.sample(reports(6, 200), 'screen-out', 'layer', 1000),
      isNull,
    );
    expect(sampler.sample(reports(7, 220), 'screen-out', 'layer', 1000), 20);
  });
}
