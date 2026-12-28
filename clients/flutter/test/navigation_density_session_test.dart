import 'dart:async';

import 'package:boohtacord_desktop/src/features/workspace/navigation/density/owner.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  late NavigationDensityOwner owner;
  late SharedPreferences store;
  late Completer<SharedPreferences> pending;
  late Completer<void> started;
  var delay = false;
  const origin = 'https://one.invalid';

  setUp(() async {
    store = await SharedPreferences.getInstance();
    pending = Completer<SharedPreferences>();
    started = Completer<void>();
    delay = false;
    owner = NavigationDensityOwner(
      storage: () async {
        if (!delay) return store;
        started.complete();
        return pending.future;
      },
    );
    addTearDown(owner.dispose);
    await owner.bind('a', origin);
    delay = true;
  });

  test('a pending density choice stays with its original account', () async {
    final save = owner.choose(NavigationDensity.compact);
    await started.future;
    delay = false;
    owner.clear();
    final other = owner.bind('b', origin);
    pending.complete(store);
    await save;
    await other;
    expect(owner.value, NavigationDensity.regular);
    expect(owner.memoryOnly, isFalse);
    await owner.bind('a', 'https://two.invalid');
    expect(owner.value, NavigationDensity.regular);
    await owner.bind('a', origin);
    expect(owner.value, NavigationDensity.compact);
  });

  test('a late write failure cannot mark the next account unsaved', () async {
    final first = owner.choose(NavigationDensity.compact);
    await started.future;
    delay = false;
    final other = owner.bind('b', origin);
    final second = owner.choose(NavigationDensity.compact);
    pending.completeError(StateError('storage unavailable'));
    await Future.wait([first, other, second]);
    expect(owner.memoryOnly, isFalse);
    await owner.bind('a', origin);
    expect(owner.value, NavigationDensity.regular);
    await owner.bind('b', origin);
    expect(owner.value, NavigationDensity.compact);
  });
}
