// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'direct_message_reply_preview.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

DirectMessageReplyPreview _$DirectMessageReplyPreviewFromJson(
  Map<String, dynamic> json,
) => $checkedCreate('DirectMessageReplyPreview', json, ($checkedConvert) {
  $checkKeys(json, requiredKeys: const ['id', 'author_id', 'body', 'deleted']);
  final val = DirectMessageReplyPreview(
    id: $checkedConvert('id', (v) => v as String),
    authorId: $checkedConvert('author_id', (v) => v as String),
    body: $checkedConvert('body', (v) => v as String),
    deleted: $checkedConvert('deleted', (v) => v as bool),
  );
  return val;
}, fieldKeyMap: const {'authorId': 'author_id'});

Map<String, dynamic> _$DirectMessageReplyPreviewToJson(
  DirectMessageReplyPreview instance,
) => <String, dynamic>{
  'id': instance.id,
  'author_id': instance.authorId,
  'body': instance.body,
  'deleted': instance.deleted,
};
