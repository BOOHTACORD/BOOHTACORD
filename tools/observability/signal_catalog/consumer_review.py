"""Conservative source-only triage; never infer production usage or deletion."""

PRODUCT_OUTCOMES = frozenset({
    'auth', 'messages', 'attachments', 'search', 'social', 'admin', 'voice',
    'screen', 'presence', 'desktop_update', 'realtime', 'profile',
})
OPERATIONAL = frozenset({'telemetry', 'database', 'storage', 'livekit', 'usage'})

DOCUMENTED_PRIVATE_OPERATIONS = {
    **{
        'boohtacord_notification_' + suffix: ('docs/operations/notifications/operator.md',)
        for suffix in ('observer_up', 'queue', 'oldest_due_seconds', 'sending_enabled', 'active_subscriptions',
                       'results_total', 'worker_health', 'worker_tick_timestamp_seconds', 'processing_seconds')
    },
    **{
        'voice_platform_client_screen_' + suffix: ('docs/runbooks/screen-qoe-sources.md',)
        for suffix in ('reports_total', 'fps', 'bitrate_kbps', 'rtt_ms', 'jitter_ms',
                       'packet_loss_percent', 'packet_loss_window_ms', 'dropped_frames',
                       'sample_age_ms', 'target_shortfall_percent', 'quality_total',
                       'adaptation_total', 'collection_state_total', 'last_report_timestamp_seconds')
    },
    **{
        'voice_platform_auth_kdf_' + suffix: ('docs/runbooks/password-kdf-admission.md',)
        for suffix in ('active', 'waiting', 'capacity', 'rejected_total', 'cancelled_total',
                       'admission_seconds', 'work_seconds')
    },
    **{
        'voice_platform_login_' + suffix: ('docs/runbooks/login-account-admission.md',)
        for suffix in ('budgets_active', 'budgets_capacity', 'reservations_active',
                       'admission_total', 'completion_total', 'admission_seconds')
    },
    **{
        'voice_platform_login_failure_' + suffix: ('docs/runbooks/login-account-admission.md',)
        for suffix in ('admission_total', 'completion_total')
    },
    **{
        'voice_platform_realtime_' + suffix: ('docs/observability/incident-signals.md',)
        for suffix in ('connections_active', 'connections_total', 'connections_rejected_total',
                       'connection_ready_seconds', 'event_delivery_seconds',
                       'session_revalidation_seconds', 'session_revalidation_failures_total',
                       'event_stage_seconds')
    },
    'voice_platform_voice_media_snapshot_success': ('docs/observability/incident-signals.md',),
    **{
        name: ('docs/observability/incident-signals.md', 'docker/observability/dashboards/incidents.json')
        for name in ('voice_platform_client_update_checks_total', 'voice_platform_realtime_reconnect_outcomes_total',
                     'voice_platform_upload_failures_total', 'voice_platform_voice_sfu_revocations_total')
    },
    **{
        name: ('docs/observability/incident-signals.md', 'docker/observability/dashboards/media-qoe.json')
        for name in ('voice_platform_voice_participants_active', 'voice_platform_voice_streams_active',
                     'voice_platform_voice_screen_streams_active')
    },
    **{
        'voice_platform_client_release_catalog_' + suffix: ('docs/architecture/client-updates.md',)
        for suffix in ('reload_total', 'valid', 'last_load_success_timestamp_seconds', 'revision')
    },
    **{
        'voice_platform_realtime_capability_connections_' + suffix: (
            'docs/observability/incident-signals.md', 'docker/observability/dashboards/incidents.json',
        )
        for suffix in ('active', 'total')
    },
}


def classify(signal):
    if signal['consumers']:
        return {
            'category': 'declared_consumer',
            'basis': 'A repository dashboard or alert has a source-level reference.',
            'limitation': 'A reference does not prove execution, runtime delivery or useful results.',
            'next_action': 'Verify the query and stored signal in the intended environment.',
        }
    if signal.get('delivery', {}).get('transport') == 'private-prometheus':
        references = DOCUMENTED_PRIVATE_OPERATIONS.get(signal.get('source_name'))
        if references:
            return {
                'category': 'operational_only',
                'basis': 'Repository operational documentation or an OTLP mirror consumer establishes an operator diagnostic role.',
                'operator_references': list(references),
                'limitation': 'Documented operational use does not prove runtime scrape, delivery or production operator usage.',
                'next_action': 'Verify the authorized private readback or its documented OTLP counterpart; do not combine duplicate sources.',
            }
    if signal['scenario'] in PRODUCT_OUTCOMES or signal['scenario'] not in OPERATIONAL:
        return {
            'category': 'consumer_needed',
            'basis': 'No declared repository consumer for a product outcome or unclassified scenario.',
            'limitation': 'The source scan cannot exclude external or ad hoc consumers.',
            'next_action': 'Review the outcome and add or document an appropriate consumer.',
        }
    return {
        'category': 'potentially_unused',
        'basis': 'No declared repository consumer for this operational signal.',
        'limitation': 'External consumers may exist; this is not evidence for deletion.',
        'next_action': 'Check operator use and either document the consumer or assess retirement.',
    }
