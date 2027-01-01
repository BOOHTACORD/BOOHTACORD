import 'dart:async';

import 'package:flutter/material.dart';

import '../../../theme.dart';
import 'widgets.dart';

typedef StartupActive = bool Function();

class NativeStartup extends StatefulWidget {
  const NativeStartup({
    super.key,
    required this.platform,
    required this.prepare,
    required this.telemetry,
  });

  static const deadline = Duration(seconds: 15);
  final Future<void> Function(StartupActive) platform;
  final Future<Widget Function()> Function(StartupActive) prepare;
  final Future<void> Function() telemetry;

  @override
  State<NativeStartup> createState() => _NativeStartupState();
}

class _NativeStartupState extends State<NativeStartup> {
  int _generation = 0;
  bool _failed = false;
  Widget? _application;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) unawaited(_start());
    });
  }

  Future<void> _start() async {
    if (_failed) setState(() => _failed = false);
    final generation = ++_generation;
    bool current() => mounted && generation == _generation;
    Future<Widget Function()?> prepare() async {
      await widget.platform(current);
      if (!current()) return null;
      return widget.prepare(current);
    }

    try {
      final activate = await prepare().timeout(NativeStartup.deadline);
      if (!current() || activate == null) return;
      final application = activate();
      setState(() => _application = application);
    } catch (_) {
      if (!current()) return;
      _generation++;
      setState(() => _failed = true);
      return;
    }
    // Telemetry is optional and must never gate the first session.
    unawaited(Future.sync(widget.telemetry).catchError((Object _) {}));
  }

  @override
  Widget build(BuildContext context) =>
      _application ??
      MaterialApp(
        title: 'BOOHTACORD',
        debugShowCheckedModeBanner: false,
        theme: guildTheme(),
        home: !_failed
            ? const LoadingScreen()
            : Scaffold(
                body: SafeArea(
                  child: Center(
                    child: SingleChildScrollView(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          const Text(
                            'Не удалось подготовить приложение. Проверьте системные запросы и повторите запуск.',
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 20),
                          FilledButton(
                            onPressed: () {
                              if (_failed) unawaited(_start());
                            },
                            child: const Text('Повторить запуск'),
                          ),
                        ],
                      ),
                    ),
                  ),
                ),
              ),
      );
}
