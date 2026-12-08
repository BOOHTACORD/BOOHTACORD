//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//

// ignore_for_file: unused_element
import 'package:json_annotation/json_annotation.dart';

part 'direct_message_reply_preview.g.dart';


@JsonSerializable(
  checked: true,
  createToJson: true,
  disallowUnrecognizedKeys: false,
  explicitToJson: true,
)
class DirectMessageReplyPreview {
  /// Returns a new [DirectMessageReplyPreview] instance.
  DirectMessageReplyPreview({

    required  this.id,

    required  this.authorId,

    required  this.body,

    required  this.deleted,
  });

  @JsonKey(

    name: r'id',
    required: true,
    includeIfNull: false,
  )


  final String id;



  @JsonKey(

    name: r'author_id',
    required: true,
    includeIfNull: false,
  )


  final String authorId;



  @JsonKey(

    name: r'body',
    required: true,
    includeIfNull: false,
  )


  final String body;



  @JsonKey(

    name: r'deleted',
    required: true,
    includeIfNull: false,
  )


  final bool deleted;





    @override
    bool operator ==(Object other) => identical(this, other) || other is DirectMessageReplyPreview &&
      other.id == id &&
      other.authorId == authorId &&
      other.body == body &&
      other.deleted == deleted;

    @override
    int get hashCode =>
        id.hashCode +
        authorId.hashCode +
        body.hashCode +
        deleted.hashCode;

  factory DirectMessageReplyPreview.fromJson(Map<String, dynamic> json) => _$DirectMessageReplyPreviewFromJson(json);

  Map<String, dynamic> toJson() => _$DirectMessageReplyPreviewToJson(this);

  @override
  String toString() {
    return toJson().toString();
  }

}
