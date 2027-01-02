package releasevoicelease

import (
	"context"
	"crypto/sha256"
	"errors"

	"github.com/google/uuid"
)

var ErrInvalidInput = errors.New("invalid voice lease release input")
var ErrIntentUnavailable = errors.New("voice recovery intent unavailable")

type Input struct {
	ActorID, LeaseID, IntentChannelID string
	LeaveParticipantSID               string
	SessionDigest                     [sha256.Size]byte
}
type Store interface {
	Release(context.Context, Input) error
}
type Service struct{ store Store }

func New(store Store) Service { return Service{store: store} }

func (service Service) Release(context context.Context, input Input) error {
	if input.ActorID == "" || input.LeaseID == "" || input.SessionDigest == [sha256.Size]byte{} {
		return ErrInvalidInput
	}
	if input.LeaveParticipantSID != "" && (input.IntentChannelID != "" || uuid.Validate(input.LeaseID) != nil) {
		return ErrInvalidInput
	}
	if input.IntentChannelID != "" {
		id, idErr := uuid.Parse(input.LeaseID)
		channel, channelErr := uuid.Parse(input.IntentChannelID)
		if idErr != nil || id.Version() != 4 || id.String() != input.LeaseID || channelErr != nil || channel.String() != input.IntentChannelID {
			return ErrInvalidInput
		}
	}
	return service.store.Release(context, input)
}
