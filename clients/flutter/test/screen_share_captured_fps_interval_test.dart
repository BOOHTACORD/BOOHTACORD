import 'package:boohtacord_desktop/src/features/screen/metrics/captured_fps.dart';
import 'package:flutter_test/flutter_test.dart';

import 'test_support/capture_source_stats.dart';

void main() {
  test(
    'rejects repeated, stale, reset, invalid and out-of-range intervals',
    () {
      final sampler = ScreenCapturedFpsSampler();
      sampler.sample(reports(1, 100), 'screen-out', 'layer', null);
      expect(
        sampler.sample(reports(1, 100), 'screen-out', 'layer', 1000),
        isNull,
      );
      expect(sampler.sample(reports(2, 130), 'screen-out', 'layer', 1000), 30);
      expect(
        sampler.sample(reports(3, 1), 'screen-out', 'layer', 1000),
        isNull,
      );
      expect(
        sampler.sample(reports(4, 301), 'screen-out', 'layer', 1000),
        isNull,
      );
      expect(
        sampler.sample(reports(5, double.nan), 'screen-out', 'layer', 1000),
        isNull,
      );
      expect(
        sampler.sample(reports(6, 100), 'screen-out', 'layer', 1000),
        isNull,
      );
      expect(
        sampler.sample(reports(19, 300), 'screen-out', 'layer', 1000),
        isNull,
      );
      expect(
        sampler.sample(reports(20, 320), 'screen-out', 'layer', 5000),
        isNull,
      );
      expect(sampler.sample(reports(21, 350), 'screen-out', 'layer', 1010), 30);
    },
  );

  test(
    'never crosses source, selected layer or publication generation boundaries',
    () {
      final sampler = ScreenCapturedFpsSampler();
      sampler.sample(reports(1, 100), 'screen-out', 'layer-a', null);
      expect(
        sampler.sample(
          reports(2, 130, source: 'other'),
          'screen-out',
          'layer-a',
          1000,
        ),
        isNull,
      );
      expect(
        sampler.sample(
          reports(3, 150, source: 'other'),
          'screen-out',
          'layer-b',
          1000,
        ),
        isNull,
      );
      expect(
        sampler.sample(
          reports(4, 170, source: 'other'),
          'screen-out',
          'layer-b',
          1000,
        ),
        20,
      );
      sampler.clear();
      expect(
        sampler.sample(
          reports(5, 190, source: 'other'),
          'screen-out',
          'layer-b',
          1000,
        ),
        isNull,
      );
    },
  );
}
