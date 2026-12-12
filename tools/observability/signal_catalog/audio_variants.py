"""Disambiguate legacy RTP samples from the RNNoise-specific sample profile."""

RNNOISE_PRODUCERS = frozenset({'clients/web/src/voice/noise_suppression/telemetry.ts',
                               'clients/flutter/lib/src/services/native_noise_telemetry.dart'})

# Full authority: backend/internal/observability/ingest_client_traces/voice_audio/attributes.go.
RTP_RELAY_CONTRACT = {
    'attributes_or_labels': ['client.platform', 'voice.audio.profile', 'direction', 'codec', 'channels',
                             'sample_rate', 'dtx', 'red', 'fec', 'stereo', 'bitrate_kbps', 'packets',
                             'jitter_ms', 'loss_percent', 'concealed_samples', 'concealment_events'],
    'attribute_contract': 'backend/internal/observability/ingest_client_traces/voice_audio/attributes.go',
    'attribute_scope': 'Bounded relay contract: the relay always supplies client.platform and ignores a '
                       'client-asserted value; voice.audio.profile uses the closed generated profile '
                       'vocabulary and direction the closed sender/receiver pair; codec, channels, '
                       'sample_rate and the dtx, red, fec and stereo flags use closed categorical '
                       'vocabularies; bitrate_kbps, packets, jitter_ms, loss_percent, concealed_samples '
                       'and concealment_events are quantized non-negative buckets whose unit is in the '
                       'field name; every stored value is a string; participant, device, room and session '
                       'identifiers, audio levels and raw audio are never exported.',
}


def separate_audio_samples(row):
    noise = [p for p in row['producer'] if p['path'] in RNNOISE_PRODUCERS]
    if row['source_name'] != 'voice.audio.sample' or not noise:
        return [row]
    is_noise_panel = lambda c: c.get('panel') == 69 and c.get('dashboard_uid') == 'boohtacord-traces'
    ordinary = {**row, 'signal_variant': 'rtp', 'producer': [p for p in row['producer'] if p not in noise],
                'consumers': [c for c in row['consumers'] if not is_noise_panel(c)], **RTP_RELAY_CONTRACT}
    rnnoise = {**row, 'signal_variant': 'rnnoise', 'producer': noise,
               'consumers': [c for c in row['consumers'] if is_noise_panel(c)],
               'attributes_or_labels': ['noise.engine', 'noise.status', 'noise.reason', 'noise.processed',
                                        'noise.underrun', 'noise.overrun', 'noise.processor_error', 'noise.fallback_frames'],
               'attribute_contract': 'backend/internal/observability/ingest_client_traces/voice_audio/noise.go',
               'attribute_scope': 'Optional bounded RNNoise categories and lifetime counter flags, not raw counters or audio.',
               'frequency': 'at most once per 10 seconds per adapter and outcome; sampled trace, not exact counts',
               'reason': 'RNNoise processing and confirmed browser fallback, not proof of audibility.'}
    return ([ordinary] if ordinary['producer'] else []) + [rnnoise]
