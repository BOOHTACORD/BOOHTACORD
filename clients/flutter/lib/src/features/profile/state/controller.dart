import 'package:flutter/foundation.dart';

import '../../../core/session/scope.dart';
import '../revision/cache.dart';
import '../../../models.dart';
import '../../../services/api_client.dart';

export 'refresh.dart';
export 'edit.dart';
export 'avatar.dart';

class ProfileController extends ChangeNotifier {
  ProfileController(
    this.api,
    this.scope, {
    required this.error,
    required this.refreshMembers,
    this.formatError,
  });
  final ApiClient api;
  final SessionScope scope;
  final void Function(String?) error;
  final String Function(Object)? formatError;
  final Future<void> Function() refreshMembers;
  OwnProfile? profile;
  bool profileLoading = false;
  bool profileSaving = false;
  String? profileLoadError;
  int avatarRevision = 0;
  int? profileRevision;
  int profileRequestSequence = 0;
  int revision = 0;
  bool disposed = false;

  bool accepts(SessionTicket ticket, int request) =>
      !disposed && ticket.isActive && revision == request;
  void changed() {
    if (!disposed) notifyListeners();
  }

  String message(Object cause) =>
      formatError?.call(cause) ??
      (cause is ApiFailure
          ? cause.message
          : 'Не удалось выполнить действие: ${cause.runtimeType}.');

  void clear() {
    cancelOperations();
    profileRequestSequence++;
    profile = null;
    profileRevision = null;
    profileLoadError = null;
    avatarRevision = 0;
  }

  bool acceptProfile(OwnProfile value, {int? minimumRevision}) {
    final incoming = memberProfileRevisions.ownRevision(value);
    if (minimumRevision != null && (incoming ?? 0) < minimumRevision) {
      return false;
    }
    if (profileRevision != null &&
        (incoming == null || incoming < profileRevision!)) {
      return false;
    }
    profile = value;
    profileRevision = incoming;
    return true;
  }

  void cancelOperations() {
    revision++;
    profileLoading = false;
    profileSaving = false;
  }

  Future<bool> save(
    Future<void> Function(bool Function()) operation, {
    void Function(Object)? onFailure,
  }) async {
    final ticket = scope.capture();
    if (disposed || !ticket.isActive) return false;
    final request = revision;
    bool active() => accepts(ticket, request);
    profileSaving = true;
    error(null);
    changed();
    try {
      await operation(active);
      return active();
    } catch (cause) {
      if (active()) {
        if (onFailure == null) {
          error(message(cause));
        } else {
          onFailure(cause);
        }
      }
      return false;
    } finally {
      if (active()) {
        profileSaving = false;
        changed();
      }
    }
  }

  @override
  void dispose() {
    disposed = true;
    clear();
    super.dispose();
  }
}
