//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//

// ignore_for_file: unused_element
import 'package:dm_history_transport/src/model/text_message_attachment.dart';
import 'package:dm_history_transport/src/model/direct_message_reply_preview.dart';
import 'package:json_annotation/json_annotation.dart';

part 'direct_message_message_history_item.g.dart';


@JsonSerializable(
  checked: true,
  createToJson: true,
  disallowUnrecognizedKeys: false,
  explicitToJson: true,
)
class DirectMessageMessageHistoryItem {
  /// Returns a new [DirectMessageMessageHistoryItem] instance.
  DirectMessageMessageHistoryItem({

    required  this.id,

    required  this.directMessageId,

    required  this.authorId,

    required  this.clientMessageId,

    required  this.body,

     this.replyToId,

     this.replyPreview,

    required  this.createdAt,

     this.editedAt,

    required  this.revision,

    required  this.deleted,

    required  this.attachments,

    required  this.mentionUserIds,
  });

  @JsonKey(

    name: r'id',
    required: true,
    includeIfNull: false,
  )


  final String id;



  @JsonKey(

    name: r'direct_message_id',
    required: true,
    includeIfNull: false,
  )


  final String directMessageId;



  @JsonKey(

    name: r'author_id',
    required: true,
    includeIfNull: false,
  )


  final String authorId;



  @JsonKey(

    name: r'client_message_id',
    required: true,
    includeIfNull: false,
  )


  final String clientMessageId;



  @JsonKey(

    name: r'body',
    required: true,
    includeIfNull: false,
  )


  final String body;



  @JsonKey(

    name: r'reply_to_id',
    required: false,
    includeIfNull: false,
  )


  final String? replyToId;



  @JsonKey(

    name: r'reply_preview',
    required: false,
    includeIfNull: false,
  )


  final DirectMessageReplyPreview? replyPreview;



  @JsonKey(

    name: r'created_at',
    required: true,
    includeIfNull: false,
  )


  final DateTime createdAt;



  @JsonKey(

    name: r'edited_at',
    required: false,
    includeIfNull: false,
  )


  final DateTime? editedAt;



          // minimum: 1
  @JsonKey(

    name: r'revision',
    required: true,
    includeIfNull: false,
  )


  final int revision;



  @JsonKey(

    name: r'deleted',
    required: true,
    includeIfNull: false,
  )


  final bool deleted;



      /// Metadata only for live message links; deleted messages return an empty array. No storage key or URL.
  @JsonKey(

    name: r'attachments',
    required: true,
    includeIfNull: false,
  )


  final List<TextMessageAttachment> attachments;



      /// Stable recipient IDs; deleted messages return empty.
  @JsonKey(

    name: r'mention_user_ids',
    required: true,
    includeIfNull: false,
  )


  final Set<String> mentionUserIds;





    @override
    bool operator ==(Object other) => identical(this, other) || other is DirectMessageMessageHistoryItem &&
      other.id == id &&
      other.directMessageId == directMessageId &&
      other.authorId == authorId &&
      other.clientMessageId == clientMessageId &&
      other.body == body &&
      other.replyToId == replyToId &&
      other.replyPreview == replyPreview &&
      other.createdAt == createdAt &&
      other.editedAt == editedAt &&
      other.revision == revision &&
      other.deleted == deleted &&
      other.attachments == attachments &&
      other.mentionUserIds == mentionUserIds;

    @override
    int get hashCode =>
        id.hashCode +
        directMessageId.hashCode +
        authorId.hashCode +
        clientMessageId.hashCode +
        body.hashCode +
        replyToId.hashCode +
        replyPreview.hashCode +
        createdAt.hashCode +
        editedAt.hashCode +
        revision.hashCode +
        deleted.hashCode +
        attachments.hashCode +
        mentionUserIds.hashCode;

  factory DirectMessageMessageHistoryItem.fromJson(Map<String, dynamic> json) => _$DirectMessageMessageHistoryItemFromJson(json);

  Map<String, dynamic> toJson() => _$DirectMessageMessageHistoryItemToJson(this);

  @override
  String toString() {
    return toJson().toString();
  }

}
