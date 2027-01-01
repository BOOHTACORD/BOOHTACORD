package connectsession

import (
	"context"
	"net/http"
	"time"

	"github.com/coder/websocket"
	sessionapi "voice-platform/backend/internal/identity/authenticate_session/api"
	"voice-platform/backend/internal/identity/session"
	observestate "voice-platform/backend/internal/maintenance/observe_state"
	eventhub "voice-platform/backend/internal/realtime/event_hub"
	"voice-platform/backend/internal/realtime/heartbeat"
)

func NewHandlerWithRoster(authenticator sessionapi.Authenticator, revalidationInterval time.Duration, now Clock, newID Identifier, observer ConnectionObserver, events *eventhub.Hub, admission Admission, maintenance *observestate.Observer, roster RosterFactory, maxRosterBytes int) http.Handler {
	now, newID = connectionDefaults(now, newID)
	revalidationInterval = boundedRevalidationInterval(revalidationInterval)
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		principal, ok := sessionapi.PrincipalFrom(request.Context())
		if !ok {
			writer.WriteHeader(http.StatusInternalServerError)
			return
		}
		if admission != nil {
			release, allowed := admission.TryAcquire(principal.AccountID, principal.SessionDigest)
			if !allowed {
				rejectAdmission(writer, observer)
				return
			}
			defer release()
		}
		cookie, err := request.Cookie(session.CookieName)
		if authenticator != nil && err != nil {
			writer.WriteHeader(http.StatusInternalServerError)
			return
		}
		connection, err := websocket.Accept(writer, request, &websocket.AcceptOptions{Subprotocols: []string{heartbeat.Protocol}})
		if err != nil {
			return
		}
		defer connection.CloseNow()
		defer observeCapabilityConnection(observer, request)()
		stopMonitor := startSessionMonitor(request.Context(), connection, authenticator, cookie, principal, revalidationInterval, observer)
		defer stopMonitor()
		rosterSub, rosterErr := subscribeRoster(request, principal, cookie, roster)
		if rosterErr != nil {
			_ = connection.Close(websocket.StatusTryAgainLater, "roster unavailable")
			return
		}
		defer closeRoster(rosterSub)
		finishHandshake := beginHandshake(request.Context())
		defer finishHandshake(errHandshakeWrite)
		var subscription *eventhub.Subscription
		if events != nil {
			subscription = events.SubscribeAccountWithCapabilities(principal.AccountID, presenceEvent(principal.AccountID, "online", newID, now), requestedCapabilities(request))
			defer subscription.Close(presenceEvent(principal.AccountID, "offline", newID, now))
		}
		acceptedAt := time.Now()
		defer observeConnection(observer)()
		maintenanceSub := subscribeMaintenance(request, maintenance)
		if maintenanceSub != nil {
			defer maintenanceSub.Close()
		}
		writeContext, cancel := context.WithTimeout(request.Context(), 5*time.Second)
		defer cancel()
		replayContext, stopReplay := replayBudget(writeContext)
		defer stopReplay()
		var replay []eventhub.Event
		var replayReason, replayEpoch string
		if request.URL.Query().Has("after") {
			if !privateEventSessionValid(writeContext, authenticator, cookie, subscription, observer) && events != nil {
				finishHandshake(errHandshakeSession)
				observeReconnectOutcome(observer, "rejected")
				_ = connection.Close(websocket.StatusPolicyViolation, "session is no longer valid")
				return
			}
			replay, replayReason, replayEpoch = loadReplay(replayContext, events, principal.AccountID, request.URL.Query().Get("after"))
			if replayReason == "" && !events.ContinuityAt(replayEpoch) {
				replay, replayReason = nil, "replay_unavailable"
			}
			if replayReason != "" && !writeEvent(writeContext, connection, newID, now, "connection.resync_required", map[string]any{"reason": replayReason}) {
				return
			}
			if replayReason != "" {
				observeReconnectOutcome(observer, "resync_required")
			}
		}
		if !writeEvent(writeContext, connection, newID, now, "connection.ready", map[string]any{}) {
			return
		}
		replayedIDs := make(map[replayKey]struct{}, len(replay))
		replayComplete := replayReason == ""
		if replayReason == "" && len(replay) > 0 {
			var connectionOpen bool
			connectionOpen, replayComplete = writeAuthorizedReplay(writeContext, replayContext, connection, authenticator, cookie, subscription, events, replayEpoch, replay, replayedIDs, newID, now, observer)
			if !connectionOpen {
				return
			}
		}
		if replayComplete && request.URL.Query().Has("after") && !events.ContinuityAt(replayEpoch) {
			replayComplete = false
			if !writeEvent(writeContext, connection, newID, now, "connection.resync_required", map[string]any{"reason": "replay_unavailable"}) {
				return
			}
			observeReconnectOutcome(observer, "resync_required")
		}
		if request.URL.Query().Has("after") && replayComplete {
			observeReconnectOutcome(observer, "replayed")
		}
		if events != nil && !writeEvent(writeContext, connection, newID, now, "presence.snapshot", map[string]any{"online_user_ids": events.OnlineAccounts(), "idle_user_ids": events.IdleAccountsSnapshot()}) {
			return
		}
		if observer != nil {
			observer.ObserveRealtimeConnectionReady(time.Since(acceptedAt))
		}
		finishHandshake(nil)
		streamEvents(connection, authenticator, cookie, subscription, events, newID, now, observer, replayedIDs, maintenanceSub, rosterSub, maxRosterBytes)
	})
}
