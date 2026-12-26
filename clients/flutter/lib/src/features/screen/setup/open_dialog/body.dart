import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;

import '../../../../services/screen_share_quality.dart';
import '../../profile/content_mode.dart';
import '../../capabilities/preflight.dart';
import '../selection/result.dart';
import '../select_source/inventory.dart';
import '../quality/picker.dart';
import '../quality/mode_picker.dart';
import 'desktop_content.dart';
import 'header.dart';
import 'footer.dart';
import 'quality_content.dart';
import 'surface.dart';

class SetupBody extends StatefulWidget {
  const SetupBody({
    super.key,
    required this.initialQuality,
    required this.allowSourceSelection,
    required this.updating,
    this.capturer,
    this.initialContentMode = ScreenShareContentMode.motion,
  });
  final ScreenShareQuality initialQuality;
  final ScreenShareContentMode initialContentMode;
  final bool allowSourceSelection, updating;
  final rtc.DesktopCapturer? capturer;
  @override
  State<SetupBody> createState() => _SetupState();
}

class _SetupState extends State<SetupBody> {
  late ScreenShareQuality quality;
  late ScreenShareContentMode contentMode;
  bool captureScreenAudio = false;
  late SourceInventory inventory;
  @override
  void initState() {
    super.initState();
    quality = widget.initialQuality;
    contentMode = widget.initialContentMode;
    inventory =
        SourceInventory(
            enabled: widget.allowSourceSelection,
            capturer: widget.capturer,
          )
          ..addListener(_changed)
          ..start();
  }

  void _changed() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    inventory.removeListener(_changed);
    inventory.dispose();
    super.dispose();
  }

  void close([ScreenShareSetupSelection? selection]) =>
      Navigator.of(context).pop(selection);
  @override
  Widget build(BuildContext context) {
    final platform = defaultTargetPlatform;
    final selected = inventory.selected;
    final dimensions = ScreenShareQuality.sourceDimensionsFromJpeg(
      selected?.thumbnail,
    );
    final capability = ScreenPreflight.detect(
      platform: platform,
      web: kIsWeb,
      selecting: widget.allowSourceSelection,
      sourceAvailable: inventory.sources.isNotEmpty,
      sourceError: inventory.error != null,
    );
    final canStart =
        capability.captureConfigured &&
        (!widget.allowSourceSelection || inventory.selected != null);
    final mode = ContentModePicker(
      value: contentMode,
      onChanged: (value) => setState(() => contentMode = value),
    );
    final picker = Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        QualityPicker(
          quality: quality,
          onChanged: (value) => setState(() => quality = value),
          advancedInitiallyExpanded: widget.updating,
          desktopModePicker: widget.allowSourceSelection ? mode : null,
        ),
        if (!widget.allowSourceSelection) mode,
      ],
    );
    return SetupSurface(
      children: [
        SetupHeader(
          updating: widget.updating,
          selecting: widget.allowSourceSelection,
          onClose: close,
        ),
        if (widget.allowSourceSelection)
          Expanded(
            child: DesktopSetupContent(
              inventory: inventory,
              capability: capability,
              picker: picker,
              audio: captureScreenAudio,
              onAudioChanged: (value) =>
                  setState(() => captureScreenAudio = value),
            ),
          )
        else
          Expanded(
            child: SetupQualityContent(
              capability: capability,
              updating: widget.updating,
              picker: picker,
              captureScreenAudio: captureScreenAudio,
              onCaptureScreenAudioChanged: (value) =>
                  setState(() => captureScreenAudio = value),
            ),
          ),
        SetupFooter(
          canStart: canStart,
          updating: widget.updating,
          selecting: widget.allowSourceSelection,
          keyboardConstrained: MediaQuery.of(context).viewInsets.bottom > 0,
          selectedName: selected?.name,
          sourceLost: inventory.selectionLost,
          awaitingDimensions:
              platform == TargetPlatform.windows &&
              selected != null &&
              dimensions == null,
          onCancel: close,
          onStart: () {
            if (widget.allowSourceSelection &&
                (inventory.selected == null ||
                    inventory.selectedId != selected?.id)) {
              return;
            }
            close(
              ScreenShareSetupSelection(
                sourceId: inventory.selectedId,
                quality: quality,
                sourceDimensions: dimensions,
                captureScreenAudio: captureScreenAudio,
                contentMode: contentMode,
              ),
            );
          },
        ),
      ],
    );
  }
}
