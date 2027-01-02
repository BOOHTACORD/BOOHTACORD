"""Finite QA stage names safe to retain from a private controller log."""
import json
import math
import re
from pathlib import Path

STAGES = frozenset({
    'actual-media-faults-accepted', 'actual-protected-bursts-accepted',
    'actual-reset-completed-focus', 'actual-reset-links-accepted',
    'actual-tempo-verified', 'actual-used-reset-rejected-focus',
    'admin-screen-ready', 'browser-api-ready-after-registration',
    'critical-burst-active-at-bottom', 'critical-burst-active-channel-confirmed', 'critical-burst-hidden-channel-created',
    'critical-burst-hidden-channel-selected', 'critical-burst-hidden-channel-visible',
    'critical-burst-navigation-open', 'header-voice-workspace-search-accepted',
    'isolated-tls-api-ready', 'member-profile-text-dm-accepted',
    'member-profile-voice-acl-accepted', 'mini-player-actual-start',
    'mini-player-auto-retained-logout-clean', 'mini-player-controls-and-cleanup-accepted',
    'mini-player-text-dm-retained', 'production-client-built',
    'chat-recovery-banner-visible', 'chat-recovery-copy-visible',
    'chat-recovery-fault-injected', 'chat-recovery-navigation-open',
    'chat-recovery-navigation-reopened', 'chat-recovery-retried',
    'chat-recovery-status-visible', 'roster-transport-restored',
    'roster-sfu-paused', 'roster-failure-event-observed',
    'roster-failure-banner-visible', 'roster-failure-copy-visible',
    'roster-failure-ui-accepted', 'roster-sfu-restored',
    'screen-share-lifecycle-returned', 'voice-retained-during-chat-recovery',
    'qa-member-channel-log-complete', 'qa-member-dm-empty-complete',
    'qa-member-dm-message-sent', 'qa-member-dm-search-complete',
    'qa-member-first-message-visible', 'qa-member-global-search-complete',
    'qa-member-login', 'qa-member-message-actions-complete',
    'qa-member-message-actions-open-mouse', 'qa-member-message-actions-open-touch',
    'qa-member-message-history-visible', 'qa-member-navigation-overlay-complete',
    'qa-member-text-channel-selected', 'qa-member-voice-prejoin-complete',
    'reference-audit-history-seeded', 'reference-channel-heading-visible',
    'reference-channel-messages-visible', 'reference-channel-refresh-restored',
    'reference-channel-selected', 'reference-guild-journey-complete',
    'reference-live-guild-rename', 'reference-security-and-access-complete',
    'reference-topology-seeded', 'reference-welcome-complete',
    'registration-outcome-accepted', 'screen-configuration-status',
    'screen-share-short-height', 'sender-screen-preview',
    'screen-short-geometry-ok', 'screen-short-frames-ok',
    'screen-preview-card-ok', 'screen-preview-decoded-ok', 'screen-preview-refresh-ok',
    'screen-share-mini-player-returned', 'screen-share-owner-controls-revealed',
    'screen-share-owner-stop-accepted', 'screen-share-owner-track-ended',
    'screen-share-view-removed',
    'settings-live-audio-accepted', 'settings-personal-api-accepted',
    'settings-profile-open', 'settings-profile-cancelled', 'settings-profile-saved',
    'settings-profile-save-disabled', 'settings-profile-draft-filled', 'settings-profile-cancel-clicked',
    'settings-profile-value-restored',
    'settings-cancel-pointer-blocked', 'settings-cancel-disabled', 'settings-cancel-ambiguous',
    'settings-cancel-outside', 'settings-cancel-other',
    'settings-profile-restored', 'settings-security-cancelled', 'settings-notifications-visible',
    'voice-interface-room-ready', 'voice-interface-deafen-tested',
    'voice-interface-share-dialog-tested', 'voice-interface-search-tested',
    'voice-interface-audio-settings-tested', 'voice-interface-text-navigation-tested',
    'voice-interface-dock-controls-tested', 'voice-interface-resize-tested',
    'voice-interface-returned-to-room',
    'two-admin-clients-authenticated',
    'auth-fixture', 'auth-healthy', 'auth-capacity', 'auth-capacity-unsaturated',
    'auth-capacity-complete', 'auth-receipt', 'auth-cleanup', 'auth-stability',
})
MARKER = re.compile(r'(?:^|\s)stage=([a-z][a-z0-9-]{0,80})(?=[:\s]|$)')


def operation_text(log, offset):
    if log is None: return ''
    try:
        with Path(log).open('rb') as stream:
            stream.seek(offset)
            return stream.read().decode('utf-8', errors='replace')
    except OSError:
        return ''


def last_failure_stage(log, offset=0):
    text = operation_text(log, offset)
    stages = [match.group(1) for match in MARKER.finditer(text) if match.group(1) in STAGES]
    return stages[-1] if stages else None


def last_short_stage_geometry(log, offset=0):
    lines = operation_text(log, offset).splitlines()
    geometry = None
    marker = 'stage=screen-share-short-height:'
    for line in lines:
        if marker not in line:
            continue
        try:
            value = json.loads(line.split(marker, 1)[1])
        except (ValueError, TypeError):
            continue
        if not isinstance(value, dict):
            continue
        dimensions = {key: value.get(key) for key in ('height', 'visibleHeight', 'dockHeight')}
        if not all(isinstance(item, (int, float)) and not isinstance(item, bool)
                   and math.isfinite(item) and 0 <= item <= 10000 for item in dimensions.values()):
            continue
        if type(value.get('dockCoversStage')) is not bool:
            continue
        geometry = {**dimensions, 'dockCoversStage': value['dockCoversStage']}
    return geometry


def last_failure_frame(log, offset=0):
    text = operation_text(log, offset).replace('\\', '/')
    stages = [m for m in MARKER.finditer(text) if m.group(1) in STAGES]
    if not stages: return None
    if stages[-1].group(1).startswith('auth-'):
        frame = r'^auth-frame=((?:run|fixture|observe|capacity|database|receipt|wire)\.py):([1-9][0-9]{0,3})\r?$'
        match = re.search(frame, text[stages[-1].end():], re.MULTILINE)
        return {'file': match.group(1), 'line': int(match.group(2))} if match else None
    owned = (r'critical_client_acceptance/(?:roster_outage|media|voice_interface|teardown)'
             r'|client_lifecycle/(?:journey/scenario|request|settings_hierarchy)')
    pattern = r'(?:^|[/ (])tools/qa/('+owned+r')\.mjs:([1-9][0-9]{0,3}):[1-9][0-9]{0,3}(?=[)\s]|$)'
    match = re.search(pattern, text[stages[-1].end():])
    if match is None: return None
    return {'file': match.group(1).rsplit('/', 1)[-1]+'.mjs', 'line': int(match.group(2))}
