//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//

// ignore_for_file: unused_element
import 'package:dm_history_transport/src/model/direct_message_message_history_item.dart';
import 'package:json_annotation/json_annotation.dart';

part 'direct_message_message_page.g.dart';


@JsonSerializable(
  checked: true,
  createToJson: true,
  disallowUnrecognizedKeys: false,
  explicitToJson: true,
)
class DirectMessageMessagePage {
  /// Returns a new [DirectMessageMessagePage] instance.
  DirectMessageMessagePage({

    required  this.messages,

     this.nextCursor,
  });

  @JsonKey(

    name: r'messages',
    required: true,
    includeIfNull: false,
  )


  final List<DirectMessageMessageHistoryItem> messages;



  @JsonKey(

    name: r'next_cursor',
    required: false,
    includeIfNull: false,
  )


  final String? nextCursor;





    @override
    bool operator ==(Object other) => identical(this, other) || other is DirectMessageMessagePage &&
      other.messages == messages &&
      other.nextCursor == nextCursor;

    @override
    int get hashCode =>
        messages.hashCode +
        nextCursor.hashCode;

  factory DirectMessageMessagePage.fromJson(Map<String, dynamic> json) => _$DirectMessageMessagePageFromJson(json);

  Map<String, dynamic> toJson() => _$DirectMessageMessagePageToJson(this);

  @override
  String toString() {
    return toJson().toString();
  }

}
