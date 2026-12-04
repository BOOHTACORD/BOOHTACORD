"""Conservative source-only triage; never infer production usage or deletion."""

PRODUCT_OUTCOMES = frozenset({
    'auth', 'messages', 'attachments', 'search', 'social', 'admin', 'voice',
    'screen', 'presence', 'desktop_update', 'realtime', 'profile',
})
OPERATIONAL = frozenset({'telemetry', 'database', 'storage', 'livekit', 'usage'})


def classify(signal):
    if signal['consumers']:
        return {
            'category': 'declared_consumer',
            'basis': 'A repository dashboard or alert has a source-level reference.',
            'limitation': 'A reference does not prove execution, runtime delivery or useful results.',
            'next_action': 'Verify the query and stored signal in the intended environment.',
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
