import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show LogicalKeyboardKey;

import '../core/http/api_failure.dart';
import '../core/session/server_address.dart';
import '../theme.dart';

class ServerAddressDialog extends StatefulWidget {
  const ServerAddressDialog({
    super.key,
    required this.initialServerUrl,
    required this.save,
  });

  final String initialServerUrl;
  final Future<void> Function(String) save;

  @override
  State<ServerAddressDialog> createState() => _ServerAddressDialogState();
}

class _ServerAddressDialogState extends State<ServerAddressDialog> {
  late final _controller = TextEditingController(text: widget.initialServerUrl);
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_saving) return;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.save(_controller.text);
      if (mounted) Navigator.pop(context);
    } catch (failure) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error =
            failure is ApiFailure && failure.code == 'INVALID_SERVER_ADDRESS'
            ? failure.message
            : const ServerStorageFailure().message;
      });
    }
  }

  void _cancel() {
    if (!_saving) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_saving,
    child: CallbackShortcuts(
      bindings: {const SingleActivator(LogicalKeyboardKey.escape): _cancel},
      child: AlertDialog(
        backgroundColor: GcColors.surface,
        title: const Text('Сервер гильдии'),
        scrollable: true,
        content: SizedBox(
          width: 460,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              TextField(
                controller: _controller,
                autofocus: true,
                enabled: !_saving,
                onSubmitted: (_) => _submit(),
                decoration: const InputDecoration(
                  labelText: 'HTTPS-адрес',
                  hintText: 'https://guild.example.com',
                ),
              ),
              if (_error != null)
                Semantics(
                  liveRegion: true,
                  child: Text(
                    _error!,
                    style: const TextStyle(color: GcColors.danger),
                  ),
                ),
            ],
          ),
        ),
        actions: [
          TextButton(
            onPressed: _saving ? null : _cancel,
            child: const Text('Отмена'),
          ),
          FilledButton(
            onPressed: _saving ? null : _submit,
            child: Text(_saving ? 'Сохранение…' : 'Сохранить'),
          ),
        ],
      ),
    ),
  );
}
