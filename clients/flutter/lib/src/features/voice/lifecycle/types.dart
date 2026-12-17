enum VoicePhase {
  idle,
  joining,
  connected,
  listener,
  reconnecting,
  leaving,
  error,
}

enum VoiceJoinTrigger { afkMove }

enum AudioActivationMode { vad, ptt }
