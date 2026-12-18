package acquirevoicelease

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"

	"github.com/google/uuid"
	flowstage "voice-platform/backend/internal/observability/flow_stage"
)

var (
	ErrInvalidInput            = errors.New("invalid voice lease input")
	ErrVoiceChannelUnavailable = errors.New("voice channel unavailable")
	ErrSessionUnavailable      = errors.New("voice session unavailable")
	ErrActiveLease             = errors.New("active voice lease exists")
	ErrIntentCancelled         = errors.New("voice recovery intent was cancelled")
	ErrVoiceTimeout            = errors.New("voice temporarily restricted")
	ErrVoiceRoomFull           = errors.New("voice room is full")
)

const VoiceRoomCapacity = 20

type Input struct {
	ActorID, ChannelID, IntentID string
	SessionDigest                [sha256.Size]byte
	Transfer                     bool
}
type Request struct {
	ID string
	Input
}
type Result struct {
	ID, ChannelID, ExistingChannelID string
	Transferred                      bool
}
type Store interface {
	Acquire(context.Context, Request) (Result, error)
}
type Service struct {
	store Store
	newID func() (string, error)
}

func New(store Store) Service { return Service{store: store, newID: newLeaseID} }

func (service Service) Acquire(context context.Context, input Input) (result Result, err error) {
	context, span := flowstage.BeginRequest(context, "voice.lease.server", "lease")
	defer func() {
		flowstage.End(span, err,
			flowstage.Reject(ErrInvalidInput, "invalid"),
			flowstage.Reject(ErrActiveLease, "conflict"),
			flowstage.Reject(ErrVoiceRoomFull, "conflict"),
			flowstage.Reject(ErrSessionUnavailable, "revoked"),
			flowstage.Reject(ErrVoiceChannelUnavailable, "permission_denied"),
			flowstage.Reject(ErrVoiceTimeout, "permission_denied"),
			flowstage.Reject(ErrIntentCancelled, "superseded"),
		)
	}()
	if input.ActorID == "" || input.ChannelID == "" || input.SessionDigest == [sha256.Size]byte{} {
		return Result{}, ErrInvalidInput
	}
	if input.IntentID != "" {
		parsed, parseErr := uuid.Parse(input.IntentID)
		if parseErr != nil || parsed.Version() != 4 || parsed.String() != input.IntentID || input.Transfer {
			return Result{}, ErrInvalidInput
		}
	}
	id, err := service.newID()
	if err != nil {
		return Result{}, fmt.Errorf("create voice lease identifier: %w", err)
	}
	result, err = service.store.Acquire(context, Request{ID: id, Input: input})
	if errors.Is(err, ErrIntentCancelled) {
		return Result{}, ErrIntentCancelled
	}
	if errors.Is(err, ErrActiveLease) {
		return result, ErrActiveLease
	}
	if errors.Is(err, ErrVoiceChannelUnavailable) || errors.Is(err, ErrSessionUnavailable) || errors.Is(err, ErrVoiceTimeout) || errors.Is(err, ErrVoiceRoomFull) {
		return Result{}, err
	}
	if err != nil {
		return Result{}, fmt.Errorf("persist voice lease: %w", err)
	}
	return result, nil
}
