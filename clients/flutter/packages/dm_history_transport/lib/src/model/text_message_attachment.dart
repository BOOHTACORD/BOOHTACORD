//
// AUTO-GENERATED FILE, DO NOT MODIFY!
//

// ignore_for_file: unused_element
import 'package:json_annotation/json_annotation.dart';

part 'text_message_attachment.g.dart';


@JsonSerializable(
  checked: true,
  createToJson: true,
  disallowUnrecognizedKeys: false,
  explicitToJson: true,
)
class TextMessageAttachment {
  /// Returns a new [TextMessageAttachment] instance.
  TextMessageAttachment({

    required  this.id,

    required  this.originalName,

    required  this.byteSize,
  });

  @JsonKey(

    name: r'id',
    required: true,
    includeIfNull: false,
  )


  final String id;



  @JsonKey(

    name: r'original_name',
    required: true,
    includeIfNull: false,
  )


  final String originalName;



          // minimum: 0
          // maximum: 25000000
  @JsonKey(

    name: r'byte_size',
    required: true,
    includeIfNull: false,
  )


  final int byteSize;





    @override
    bool operator ==(Object other) => identical(this, other) || other is TextMessageAttachment &&
      other.id == id &&
      other.originalName == originalName &&
      other.byteSize == byteSize;

    @override
    int get hashCode =>
        id.hashCode +
        originalName.hashCode +
        byteSize.hashCode;

  factory TextMessageAttachment.fromJson(Map<String, dynamic> json) => _$TextMessageAttachmentFromJson(json);

  Map<String, dynamic> toJson() => _$TextMessageAttachmentToJson(this);

  @override
  String toString() {
    return toJson().toString();
  }

}
