"""Disambiguate legacy RTP samples from the RNNoise-specific sample profile."""

RNNOISE_PRODUCERS = frozenset({'clients/web/src/voice/noise_suppression/telemetry.ts',
                               'clients/flutter/lib/src/services/native_noise_telemetry.dart'})


def separate_audio_samples(row):
    noise = [p for p in row['producer'] if p['path'] in RNNOISE_PRODUCERS]
    if row['source_name'] != 'voice.audio.sample' or not noise:
        return [row]
    is_noise_panel = lambda c: c.get('panel') == 69 and c.get('dashboard_uid') == 'boohtacord-traces'
    ordinary = {**row, 'signal_variant': 'rtp', 'producer': [p for p in row['producer'] if p not in noise],
                'consumers': [c for c in row['consumers'] if not is_noise_panel(c)]}
    rnnoise = {**row, 'signal_variant': 'rnnoise', 'producer': noise,
               'consumers': [c for c in row['consumers'] if is_noise_panel(c)],
               'attributes_or_labels': ['noise.engine', 'noise.status', 'noise.reason', 'noise.processed',
                                        'noise.underrun', 'noise.overrun', 'noise.processor_error', 'noise.fallback_frames'],
               'attribute_contract': 'backend/internal/observability/ingest_client_traces/voice_audio/noise.go',
               'attribute_scope': 'Optional bounded RNNoise categories and lifetime counter flags, not raw counters or audio.',
               'frequency': 'at most once per 10 seconds per adapter and outcome; sampled trace, not exact counts',
               'reason': 'RNNoise processing and confirmed browser fallback, not proof of audibility.'}
    return ([ordinary] if ordinary['producer'] else []) + [rnnoise]
