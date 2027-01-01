part of 'firebase_driver.dart';

class FirebasePushSource {
  const FirebasePushSource();
  Future<void> prepare() => prepareNativePush();
  Future<void> configure(PushBuildConfig configuration) async {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp(options: configuration.options);
    }
    final app = Firebase.app();
    if (app.options.appId != configuration.options.appId ||
        app.options.projectId != configuration.options.projectId) {
      throw const PushUnavailable('configuration');
    }
    await FirebaseMessaging.instance.setAutoInitEnabled(false);
    await FirebaseMessaging.instance
        .setForegroundNotificationPresentationOptions(
          alert: false,
          badge: false,
          sound: false,
        );
  }

  void installBackgroundHandler() =>
      FirebaseMessaging.onBackgroundMessage(remoteBackgroundMessage);

  Stream<RemoteMessage> get messages => FirebaseMessaging.onMessage;
  Stream<RemoteMessage> get taps => FirebaseMessaging.onMessageOpenedApp;
  Stream<String> get targets => FirebaseMessaging.instance.onRegistered;
}
