import 'dart:io';

import 'package:crypto/crypto.dart';

/// Hash the files beside this runner. Never export local paths or build flags.
Future<Map<String, String>> probeBuild() async {
  final root = File(Platform.resolvedExecutable).parent.uri;
  final files = <String, String>{};
  for (final name in const [
    'boohtacord_desktop.exe',
    'data/flutter_assets/kernel_blob.bin',
    'flutter_webrtc_plugin.dll',
    'livekit_client_plugin.dll',
    'libwebrtc.dll',
    'boohta_deepfilter.dll',
    'boohta_deepfilter_model.tar.gz',
  ]) {
    final file = File.fromUri(root.resolve(name));
    files[name] = (await sha256.bind(file.openRead()).single).toString();
  }
  return files;
}
