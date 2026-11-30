/// Carries the acquired lease when its credential request fails.
class VoiceCredentialFailure implements Exception {
  const VoiceCredentialFailure(this.leaseId, this.cause);
  final String leaseId;
  final Object cause;
}
