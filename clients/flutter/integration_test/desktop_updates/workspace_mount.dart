import 'package:boohtacord_desktop/src/app.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

// runApp schedules root attachment on a later event-loop turn. Flutter's
// Finder dereferences rootElement even when no widgets have mounted yet.
bool get workspaceMounted =>
    WidgetsBinding.instance.rootElement != null &&
    find.byType(BoohtacordApp).evaluate().isNotEmpty;
