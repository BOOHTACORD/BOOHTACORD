package snapshotlivekitpresence

import (
	"context"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	"github.com/twitchtv/twirp"
)

// CountRoomParticipants asks the private RoomService for one exact voice room.
func (client Client) CountRoomParticipants(ctx context.Context, channelID string) (int, error) {
	participants, err := client.roomParticipants(ctx, channelID)
	return len(participants), err
}

// HasRoomParticipant checks one exact lease in the live room roster. Unknown or
// malformed participant identities cannot establish that the lease is absent.
func (client Client) HasRoomParticipant(ctx context.Context, channelID, leaseID string) (bool, error) {
	if uuid.Validate(leaseID) != nil {
		return false, ErrUnavailable
	}
	participants, err := client.roomParticipants(ctx, channelID)
	if err != nil {
		return false, err
	}
	identity := "voice-lease:" + leaseID
	for _, participant := range participants {
		if participant == nil || participant.GetIdentity() == "" {
			return false, ErrUnavailable
		}
		if participant.GetIdentity() == identity {
			return true, nil
		}
	}
	return false, nil
}

// roomParticipants only trusts a successful, exact room lookup. The deployed
// LiveKit API uses PSRPC so participant listings come from the running room.
func (client Client) roomParticipants(ctx context.Context, channelID string) ([]*livekit.ParticipantInfo, error) {
	if uuid.Validate(channelID) != nil {
		return nil, ErrUnavailable
	}
	roomName := "voice:" + channelID
	listToken, err := client.token(auth.VideoGrant{RoomList: true})
	if err != nil {
		return nil, ErrUnavailable
	}
	rooms, err := client.service(listToken).ListRooms(ctx, &livekit.ListRoomsRequest{Names: []string{roomName}})
	if err != nil || rooms == nil || len(rooms.GetRooms()) > 1 {
		return nil, ErrUnavailable
	}
	if len(rooms.GetRooms()) == 0 {
		return nil, nil
	}
	if rooms.GetRooms()[0] == nil || rooms.GetRooms()[0].GetName() != roomName {
		return nil, ErrUnavailable
	}
	participantToken, err := client.token(auth.VideoGrant{RoomAdmin: true, Room: roomName})
	if err != nil {
		return nil, ErrUnavailable
	}
	participants, err := client.readListedRoomParticipants(ctx, roomName, participantToken)
	if err != nil || participants == nil {
		return nil, ErrUnavailable
	}
	return participants.GetParticipants(), nil
}

// readListedRoomParticipants recovers the pinned LiveKit server's missing room
// responder after an abrupt restart. The caller has already verified that the
// exact voice room was listed. Only a fresh participant read establishes absence.
func (client Client) readListedRoomParticipants(ctx context.Context, roomName, token string) (*livekit.ListParticipantsResponse, error) {
	service := client.service(token)
	request := &livekit.ListParticipantsRequest{Room: roomName}
	participants, err := service.ListParticipants(ctx, request)
	var upstream twirp.Error
	if !errors.As(err, &upstream) || upstream.Code() != twirp.Unavailable ||
		strings.TrimPrefix(upstream.Msg(), "twirp error unknown: ") != "no response from servers" || ctx.Err() != nil {
		return participants, err
	}

	// Creating an already listed room by name is idempotent and restores its
	// in-memory responder. Do not supply new room settings or delete the room.
	createToken, err := client.token(auth.VideoGrant{RoomCreate: true, Room: roomName})
	if err != nil {
		return nil, ErrUnavailable
	}
	room, err := client.service(createToken).CreateRoom(ctx, &livekit.CreateRoomRequest{Name: roomName})
	if err != nil {
		return nil, err
	}
	if room == nil || room.GetName() != roomName {
		return nil, ErrUnavailable
	}
	return service.ListParticipants(ctx, request)
}
