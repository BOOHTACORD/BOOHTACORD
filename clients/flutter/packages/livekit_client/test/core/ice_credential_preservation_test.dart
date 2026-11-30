// Copyright 2024 LiveKit, Inc.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import 'package:flutter_test/flutter_test.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart' as rtc;
import 'package:livekit_client/livekit_client.dart';
import 'package:livekit_client/src/core/transport.dart';
import 'package:livekit_client/src/core/transport_ice_credentials.dart';
import 'package:sdp_transform/sdp_transform.dart' as sdp;

const source =
    'v=0\r\n'
    'o=- 1 1 IN IP4 127.0.0.1\r\n'
    's=-\r\n'
    't=0 0\r\n'
    'a=ice-ufrag:0001\r\n'
    'a=ice-pwd:0000000000000000000001\r\n'
    'm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n'
    'c=IN IP4 0.0.0.0\r\n'
    'a=mid:0\r\n'
    'a=ice-ufrag:0002\r\n'
    'a=ice-pwd:0000000000000000000002\r\n';

class Peer implements rtc.RTCPeerConnection {
  rtc.RTCSessionDescription? applied;
  @override
  Future<rtc.RTCSignalingState?> getSignalingState() async => rtc.RTCSignalingState.RTCSignalingStateStable;
  @override
  Future<rtc.RTCSessionDescription> createOffer([Map<String, dynamic> constraints = const {}]) async =>
      rtc.RTCSessionDescription(source, 'offer');
  @override
  Future<void> setLocalDescription(rtc.RTCSessionDescription description) async {
    applied = description;
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

void main() {
  test('SDP transformation preserves numeric ICE credentials', () {
    final actual = preserveIceCredentials(source, sdp.write(sdp.parse(source), null));
    expect(actual, contains('a=ice-ufrag:0001\r\n'));
    expect(actual, contains('a=ice-ufrag:0002\r\n'));
    expect(actual, contains('a=ice-pwd:0000000000000000000001\r\n'));
    expect(actual, contains('a=ice-pwd:0000000000000000000002\r\n'));
  });

  test('missing credential in transformed SDP falls back to original', () {
    final transformed = sdp.write(sdp.parse(source), null).replaceFirst(RegExp(r'a=ice-ufrag:[^\r\n]*\r\n'), '');
    expect(preserveIceCredentials(source, transformed), source);
  });

  test('credentials cannot migrate between SDP sections', () {
    final transformed = source
        .replaceFirst('a=ice-ufrag:0001\r\n', '')
        .replaceFirst('a=ice-ufrag:0002\r\n', 'a=ice-ufrag:0001\r\na=ice-ufrag:0002\r\n');
    expect(preserveIceCredentials(source, transformed), source);
  });

  test('real transport applies and sends the exact ICE credentials', () async {
    final peer = Peer();
    final transport = await Transport.create(
      (configuration, [constraints = const {}]) async => peer,
      connectOptions: const ConnectOptions(),
    );
    rtc.RTCSessionDescription? sent;
    transport.onOffer = (offer) => sent = offer;
    await transport.createAndSendOffer();
    expect(peer.applied?.sdp, contains('a=ice-ufrag:0001\r\n'));
    expect(peer.applied?.sdp, contains('a=ice-ufrag:0002\r\n'));
    expect(sent?.sdp, contains('a=ice-pwd:0000000000000000000001\r\n'));
    expect(sent?.sdp, contains('a=ice-pwd:0000000000000000000002\r\n'));
  });
}
