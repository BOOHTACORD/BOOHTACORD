CREATE TABLE IF NOT EXISTS voice_recovery_intents (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    session_token_digest BYTEA NOT NULL REFERENCES sessions(token_digest) ON DELETE CASCADE,
    intent_id UUID NOT NULL,
    channel_id UUID NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
    lease_id UUID REFERENCES voice_leases(id) ON DELETE RESTRICT,
    cancelled BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, session_token_digest, intent_id),
    CHECK (cancelled OR lease_id IS NOT NULL)
);
