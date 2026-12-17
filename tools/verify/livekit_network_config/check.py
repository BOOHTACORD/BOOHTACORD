"""Check private LiveKit wiring and hashes recorded in its evidence."""
import hashlib
import json
from pathlib import Path

from .configuration import read, load_configs
from .model import metrics_reachable_peers, validate
from .historical_artifact import configuration_evidence_content
from .review_history import REVIEWS, verify_review

# The latest historical source-only evidence was recorded against this revision.
HISTORICAL_EVIDENCE_REVISION = 'c875c5d686f99d47ca28c511eecd5213c7a3319a'

def main():
    root = Path(__file__).resolve().parents[3]
    livekit, deploy, observability, prometheus, alerts = load_configs(root)
    validate(livekit, deploy, observability, prometheus, alerts)
    peers = ", ".join(sorted(metrics_reachable_peers(deploy, observability)))
    evidence_path = root / "evidence/media/livekit-network-config-2026-10-07.json"
    evidence = json.loads(evidence_path.read_text(encoding="utf-8"))
    # Historical deployment evidence stays immutable; later source-only revalidation
    # records intentional monitoring wiring changes without claiming a physical probe.
    current = root / "evidence/media/livekit-network-config-2026-10-08-roster-alerts.json"
    revalidation = json.loads(current.read_text(encoding="utf-8"))
    telemetry = read(root, "evidence/media/livekit-network-config-2026-10-21-telemetry.json")
    observability = read(root, "evidence/media/livekit-network-config-2026-10-22-observability.json")
    notifications = read(root, "evidence/media/livekit-network-config-2026-10-25-notifications.json")
    screen_previews = read(root, "evidence/media/livekit-network-config-2026-10-29-screen-previews.json")
    explicit_node_ip = read(root, "evidence/media/livekit-network-config-2026-11-01-explicit-node-ip.json")
    rtc_network = read(root, "evidence/media/livekit-rtc-network-2026-11-01.json")
    history_edit = read(root, "evidence/media/livekit-network-history-edit-2026-11-03.json")
    egress = read(root, "evidence/media/livekit-network-config-2026-11-04-egress.json")
    voice_recovery = read(root, "evidence/media/livekit-network-voice-recovery-2026-11-04.json")
    merged_sources = read(root, "evidence/media/livekit-network-history-merge-2026-11-04.json")
    audio_coexistence = read(root, "evidence/media/livekit-network-audio-coexistence-2026-11-05.json")
    release_headroom = read(root, "evidence/media/livekit-network-release-headroom-2026-11-05.json")
    audio_check = read(root, "evidence/media/livekit-network-audio-check-2026-11-05.json")
    android_network_loss = read(root, "evidence/media/livekit-android-network-loss-2026-11-06.json")
    roster_revalidation = read(root, "evidence/media/livekit-network-roster-2026-11-07.json")
    sound_revalidation = read(root, "evidence/media/livekit-network-sound-policy-2026-11-07.json")
    sound_preferences = read(root, "evidence/media/livekit-network-sound-preferences-2026-11-07.json")
    sound_flutter = read(root, "evidence/media/livekit-network-sound-flutter-2026-11-07.json")
    sound_concurrency = read(root, "evidence/media/livekit-network-sound-concurrency-2026-11-07.json")
    sound_native_api = read(root, "evidence/media/livekit-network-sound-native-api-2026-11-07.json")
    sound_native_fence = read(root, "evidence/media/livekit-network-sound-native-fence-2026-11-07.json")
    sound_native_controller = read(root, "evidence/media/livekit-network-sound-native-controller-2026-11-07.json")
    sound_web_safety = read(root, "evidence/media/livekit-network-sound-web-safety-2026-11-07.json")
    sound_web_controls = read(root, "evidence/media/livekit-network-sound-web-controls-2026-11-07.json")
    sound_web_queue = read(root, "evidence/media/livekit-network-sound-web-queue-2026-11-07.json")
    sound_web_loader = read(root, "evidence/media/livekit-network-sound-web-loader-2026-11-07.json")
    sound_integration = read(root, "evidence/media/livekit-network-sound-integration-2026-11-07.json")
    welcome_revalidation = read(root, "evidence/media/livekit-network-welcome-2026-11-07.json")
    welcome_parity = read(root, "evidence/media/livekit-network-welcome-parity-2026-11-07.json")
    welcome_windows = read(root, "evidence/media/livekit-network-welcome-windows-2026-11-07.json")
    expected_artifacts = (evidence["repository_artifacts"] | revalidation["repository_artifacts"]
                          | telemetry["repository_artifacts"] | observability["repository_artifacts"]
                          | notifications["repository_artifacts"] | screen_previews["repository_artifacts"]
                          | explicit_node_ip["repository_artifacts"]
                          | rtc_network["repository_artifacts"] | history_edit["repository_artifacts"]
                          | egress["repository_artifacts"] | voice_recovery["repository_artifacts"]
                          | merged_sources["repository_artifacts"]
                          | audio_coexistence["repository_artifacts"]
                          | release_headroom["repository_artifacts"]
                          | audio_check["repository_artifacts"]
                          | android_network_loss["repository_artifacts"]
                          | sound_revalidation["repository_artifacts"]
                          | sound_preferences["repository_artifacts"]
                          | sound_flutter["repository_artifacts"] | sound_concurrency["repository_artifacts"]
                          | sound_native_api["repository_artifacts"] | sound_native_fence["repository_artifacts"]
                          | sound_native_controller["repository_artifacts"] | sound_web_safety["repository_artifacts"]
                          | sound_web_controls["repository_artifacts"] | sound_web_queue["repository_artifacts"]
                          | sound_web_loader["repository_artifacts"] | sound_integration["repository_artifacts"]
                          | roster_revalidation["repository_artifacts"]
                          | welcome_revalidation["repository_artifacts"] | welcome_parity["repository_artifacts"] | welcome_windows["repository_artifacts"] )
    release_metadata = read(root, "evidence/media/livekit-network-release-metadata-2026-11-08.json")
    expected_artifacts |= release_metadata["repository_artifacts"]
    chat_ux_metadata = read(root, "evidence/media/livekit-network-release-metadata-2026-11-09-chat-ux.json")
    expected_artifacts |= chat_ux_metadata["repository_artifacts"]
    roster_ws_source = read(root, "evidence/media/livekit-network-roster-ws-source-2026-11-09.json")
    expected_artifacts |= roster_ws_source["repository_artifacts"]
    for name, revision in REVIEWS.items():
        review = read(root, f"evidence/media/{name}")
        verify_review(root, revision, review["repository_artifacts"])
    speaker_activity = read(root, "evidence/media/livekit-network-speaker-activity-2026-11-10.json")
    expected_artifacts |= speaker_activity["repository_artifacts"]
    product_map_source = read(root, "evidence/media/livekit-network-product-map-2026-11-10.json")
    expected_artifacts |= product_map_source["repository_artifacts"]
    afk_source = read(root, "evidence/media/livekit-network-afk-source-2026-11-14.json")
    expected_artifacts |= afk_source["repository_artifacts"]
    deafen_source = read(root, "evidence/media/livekit-network-voice-deafen-source-2026-11-14.json")
    expected_artifacts |= deafen_source["repository_artifacts"]
    ci_routing = read(root, "evidence/media/livekit-network-config-ci-routing-2026-11-30-reviewed-actions.json")
    expected_artifacts |= ci_routing["repository_artifacts"]
    background_playback_source = read(
        root,
        "evidence/media/livekit-network-android-background-playback-2026-11-21.json",
    )
    expected_artifacts |= background_playback_source["repository_artifacts"]
    recovery_sources = read(root, "evidence/media/livekit-network-recovery-source-2026-11-30.json")
    expected_artifacts |= recovery_sources["repository_artifacts"]
    reconnect_source = read(root, "evidence/media/livekit-network-reconnect-fence-2026-11-30.json")
    expected_artifacts |= reconnect_source["repository_artifacts"]
    web_attempt_owner = read(root, "evidence/media/livekit-network-web-attempt-owner-2026-12-01.json")
    expected_artifacts |= web_attempt_owner["repository_artifacts"]
    flutter_attempt_owner = read(root, "evidence/media/livekit-network-flutter-attempt-owner-2026-12-01.json")
    expected_artifacts |= flutter_attempt_owner["repository_artifacts"]
    issue835_ci = read(root, "evidence/media/livekit-network-issue835-ci-2026-12-04.json")
    expected_artifacts |= issue835_ci["repository_artifacts"]
    dm_history_ci = read(root, "evidence/media/livekit-network-dm-history-ci-2026-12-08.json")
    expected_artifacts |= dm_history_ci["repository_artifacts"]
    trace_dashboard_ci = read(root, "evidence/media/livekit-network-trace-dashboard-ci-2026-12-08.json")
    expected_artifacts |= trace_dashboard_ci["repository_artifacts"]
    expected_artifacts |= read(root, "evidence/media/livekit-network-web-voice-transfer-flow-2026-12-13.json")["repository_artifacts"]
    expected_artifacts |= read(root, "evidence/media/livekit-network-native-deafen-recovery-2026-12-17.json")["repository_artifacts"]
    for path, expected in expected_artifacts.items():
        content = configuration_evidence_content(root, HISTORICAL_EVIDENCE_REVISION, path)
        content = content.replace(b"\r\n", b"\n")
        actual = hashlib.sha256(content).hexdigest()
        if expected != f"sha256:{actual}":
            raise ValueError(f"repository artifact hash differs for {path}")
    print(f"LiveKit metrics peer set: {peers}")
    print("LiveKit ports, peer boundary, metric labels, allowlist, and alert are valid")

if __name__ == "__main__":
    main()
