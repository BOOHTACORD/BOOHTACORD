// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'text_message_attachment.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

TextMessageAttachment _$TextMessageAttachmentFromJson(
  Map<String, dynamic> json,
) => $checkedCreate(
  'TextMessageAttachment',
  json,
  ($checkedConvert) {
    $checkKeys(json, requiredKeys: const ['id', 'original_name', 'byte_size']);
    final val = TextMessageAttachment(
      id: $checkedConvert('id', (v) => v as String),
      originalName: $checkedConvert('original_name', (v) => v as String),
      byteSize: $checkedConvert('byte_size', (v) => (v as num).toInt()),
    );
    return val;
  },
  fieldKeyMap: const {'originalName': 'original_name', 'byteSize': 'byte_size'},
);

Map<String, dynamic> _$TextMessageAttachmentToJson(
  TextMessageAttachment instance,
) => <String, dynamic>{
  'id': instance.id,
  'original_name': instance.originalName,
  'byte_size': instance.byteSize,
};
