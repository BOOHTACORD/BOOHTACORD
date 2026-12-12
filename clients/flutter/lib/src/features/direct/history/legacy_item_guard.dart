import '../../../models.dart';

/// Result of replaying the installed client's per-item read over one raw
/// history item.
class GuardedHistoryItem {
  GuardedHistoryItem({
    required this.json,
    required this.mentionUserIds,
    required this.clientMessageId,
  });

  /// Normalized copy (the decoded input is never mutated) that satisfies the
  /// generated DTO decoder's required keys and types.
  final Map<String, dynamic> json;

  /// The installed client's raw filtered mention list: order and duplicates
  /// preserved, which the generated DTO's Set cannot represent.
  final List<String> mentionUserIds;

  /// Raw nullable read: an absent or null client_message_id stays null for
  /// the domain object even though the generated decoder needs a String.
  final String? clientMessageId;
}

/// Replays the installed DirectChatMessage.fromJson evaluation order over one
/// raw item so its failures keep the historical TypeError/FormatException
/// categories before the generated DTO decoder can re-wrap them as
/// CheckedFromJsonException. The source map is never mutated.
GuardedHistoryItem guardHistoryItem(Map<String, dynamic> source) {
  source['id'] as String;
  source['direct_message_id'] as String;
  source['author_id'] as String;
  source['body'] as String?;
  DateTime.parse(source['created_at'] as String);
  source['deleted'] as bool?;
  source['revision'] as int;
  final clientMessageId = source['client_message_id'] as String?;
  final mentionUserIds =
      (source['mention_user_ids'] as List<dynamic>? ?? const <dynamic>[])
          .whereType<String>()
          .toList(growable: false);
  source['reply_to_id'] as String?;
  final preview = source['reply_preview'];
  Map<String, dynamic>? previewJson;
  if (preview is Map<String, dynamic>) {
    preview['id'] as String;
    preview['author_id'] as String;
    preview['body'] as String?;
    preview['deleted'] as bool?;
    previewJson = Map<String, dynamic>.of(preview);
    previewJson['body'] ??= '';
    previewJson['deleted'] ??= false;
  } else if (preview != null) {
    // The installed client treats a non-map preview as absent, not invalid.
    previewJson = null;
  }
  parseMessageAttachments(source['attachments']);
  if (source['edited_at'] != null) {
    DateTime.parse(source['edited_at'] as String);
  }
  final json = Map<String, dynamic>.of(source);
  json['body'] ??= '';
  json['deleted'] ??= false;
  json['client_message_id'] ??= '';
  json['attachments'] ??= const <dynamic>[];
  json['mention_user_ids'] = mentionUserIds;
  json['reply_preview'] = previewJson;
  return GuardedHistoryItem(
    json: json,
    mentionUserIds: mentionUserIds,
    clientMessageId: clientMessageId,
  );
}
