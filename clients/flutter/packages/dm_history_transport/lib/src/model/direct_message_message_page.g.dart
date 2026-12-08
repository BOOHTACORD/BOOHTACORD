// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'direct_message_message_page.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

DirectMessageMessagePage _$DirectMessageMessagePageFromJson(
  Map<String, dynamic> json,
) => $checkedCreate('DirectMessageMessagePage', json, ($checkedConvert) {
  $checkKeys(json, requiredKeys: const ['messages']);
  final val = DirectMessageMessagePage(
    messages: $checkedConvert(
      'messages',
      (v) => (v as List<dynamic>)
          .map(
            (e) => DirectMessageMessageHistoryItem.fromJson(
              e as Map<String, dynamic>,
            ),
          )
          .toList(),
    ),
    nextCursor: $checkedConvert('next_cursor', (v) => v as String?),
  );
  return val;
}, fieldKeyMap: const {'nextCursor': 'next_cursor'});

Map<String, dynamic> _$DirectMessageMessagePageToJson(
  DirectMessageMessagePage instance,
) => <String, dynamic>{
  'messages': instance.messages.map((e) => e.toJson()).toList(),
  'next_cursor': ?instance.nextCursor,
};
