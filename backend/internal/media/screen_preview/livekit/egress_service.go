package screenpreviewlivekit

import (
	"context"
	"net/http"
	"time"

	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
)

func (capture *Capturer) list(ctx context.Context, service livekit.Egress, roomName string) ([]*livekit.EgressInfo, error) {
	var items []*livekit.EgressInfo
	request := &livekit.ListEgressRequest{RoomName: roomName, Active: true}
	for page := 0; page < 100; page++ {
		response, err := service.ListEgress(ctx, request)
		if err != nil || response == nil {
			return nil, ErrUnavailable
		}
		items = append(items, response.GetItems()...)
		if response.GetNextPageToken() == nil || response.GetNextPageToken().GetToken() == "" {
			return items, nil
		}
		request.PageToken = response.GetNextPageToken()
	}
	return nil, ErrUnavailable
}

func (capture *Capturer) egressService(roomName string) (livekit.Egress, error) {
	token, err := auth.NewAccessToken(capture.config.APIKey, capture.config.APISecret).
		SetVideoGrant(&auth.VideoGrant{RoomRecord: true, Room: roomName}).SetValidFor(time.Minute).ToJWT()
	if err != nil {
		return nil, ErrUnavailable
	}
	return livekit.NewEgressJSONClient(capture.config.URL, &http.Client{Timeout: egressHTTPTimeout,
		Transport: bearerTransport{token: token, next: capture.transport()}}), nil
}

func (capture *Capturer) globalEgressService() (livekit.Egress, error) {
	token, err := auth.NewAccessToken(capture.config.APIKey, capture.config.APISecret).
		SetVideoGrant(&auth.VideoGrant{RoomRecord: true, RoomList: true}).SetValidFor(time.Minute).ToJWT()
	if err != nil {
		return nil, ErrUnavailable
	}
	return livekit.NewEgressJSONClient(capture.config.URL, &http.Client{Timeout: egressHTTPTimeout,
		Transport: bearerTransport{token: token, next: capture.transport()}}), nil
}

func (capture *Capturer) transport() http.RoundTripper {
	if capture.config.HTTPTransport != nil {
		return capture.config.HTTPTransport
	}
	return http.DefaultTransport
}
