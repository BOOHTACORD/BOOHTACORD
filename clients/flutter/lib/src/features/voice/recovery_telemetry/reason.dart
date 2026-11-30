String recoveryTerminalReason(String reason) => switch (reason) {
  'CHANNEL_CLOSED' => 'channel',
  'TRANSFER' => 'conflict',
  'KICK' || 'BANNED' || 'SESSION_REVOKED' || 'LOGOUT' => 'access',
  _ => 'other',
};
