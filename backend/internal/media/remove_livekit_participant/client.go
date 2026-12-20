package removelivekitparticipant

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"
	presence "voice-platform/backend/internal/media/snapshot_livekit_presence"
	incident "voice-platform/backend/internal/observability/observe_incidents"

	"github.com/google/uuid"
	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	"github.com/twitchtv/twirp"
)

var (
	ErrInvalidConfig          = errors.New("invalid livekit room service configuration")
	ErrInvalidInput           = errors.New("invalid livekit participant removal input")
	ErrParticipantAbsent      = errors.New("livekit participant absent")
	ErrRoomServiceUnavailable = errors.New("livekit room service unavailable")
)

type Config struct{ URL, APIKey, APISecret string }

type Client struct {
	config   Config
	presence presence.Client
}

func New(config Config) (Client, error) {
	snapshot, err := presence.New(presence.Config{URL: config.URL, APIKey: config.APIKey, APISecret: config.APISecret})
	if err != nil {
		return Client{}, ErrInvalidConfig
	}
	return Client{config: config, presence: snapshot}, nil
}

func (client Client) Remove(ctx context.Context, leaseID, channelID string) error {
	if uuid.Validate(leaseID) != nil || uuid.Validate(channelID) != nil {
		return ErrInvalidInput
	}
	if present, err := client.presence.HasRoomParticipant(ctx, channelID, leaseID); err == nil && !present {
		return ErrParticipantAbsent
	}
	token, err := auth.NewAccessToken(client.config.APIKey, client.config.APISecret).
		SetVideoGrant(&auth.VideoGrant{RoomAdmin: true, Room: "voice:" + channelID}).
		SetValidFor(time.Minute).
		ToJWT()
	if err != nil {
		return fmt.Errorf("sign private livekit room service credential: %w", err)
	}
	roomService := livekit.NewRoomServiceJSONClient(client.config.URL, &http.Client{Transport: bearerTransport{token: token, next: http.DefaultTransport}})
	_, err = roomService.RemoveParticipant(ctx, &livekit.RoomParticipantIdentity{Room: "voice:" + channelID, Identity: "voice-lease:" + leaseID})
	if err == nil {
		return nil
	}
	var twirpError twirp.Error
	if errors.As(err, &twirpError) && twirpError.Code() == twirp.NotFound {
		return ErrParticipantAbsent
	}
	return ErrRoomServiceUnavailable
}

type bearerTransport struct {
	token string
	next  http.RoundTripper
}

func (transport bearerTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	clone := request.Clone(request.Context())
	clone.Header = request.Header.Clone()
	clone.Header.Set("Authorization", "Bearer "+transport.token)
	started := time.Now()
	response, err := transport.next.RoundTrip(clone)
	observedErr := err
	if observedErr == nil && (response == nil || response.StatusCode >= 400) {
		observedErr = ErrRoomServiceUnavailable
	}
	incident.Observe("livekit_remove", started, observedErr)
	return response, err
}
