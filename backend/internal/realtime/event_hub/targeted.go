package eventhub

import (
	"context"
	"errors"
	"maps"
)

var ErrCriticalBackpressure = errors.New("critical realtime delivery is saturated")

// PublishToAccountsTransient sends a private invalidation without writing it
// to the replay journal. The recipient reloads the authorized snapshot.
func (hub *Hub) PublishToAccountsTransient(accountIDs []string, event Event) {
	if hub == nil || len(accountIDs) == 0 {
		return
	}
	targets := make(map[string]struct{}, len(accountIDs))
	for _, accountID := range accountIDs {
		if accountID != "" {
			targets[accountID] = struct{}{}
		}
	}
	if len(targets) == 0 {
		return
	}
	hub.mu.Lock()
	defer hub.mu.Unlock()
	for subscription := range hub.subscribers {
		if _, targeted := targets[subscription.accountID]; targeted {
			if subscription.dropped {
				if subscription.AllowsKind(event.Kind) {
					subscription.retainCriticalLocked(event)
				}
			} else {
				hub.deliverLocked(subscription, event)
			}
		}
	}
}

// PublishToAccountsTransientCoalesced emits a private, non-journaled event and
// replaces a queued event with the same transient key for each recipient.
func (hub *Hub) PublishToAccountsTransientCoalesced(accountIDs []string, event Event, key string) {
	if hub == nil || len(accountIDs) == 0 {
		return
	}
	targets := make(map[string]struct{}, len(accountIDs))
	for _, accountID := range accountIDs {
		if accountID != "" {
			targets[accountID] = struct{}{}
		}
	}
	if len(targets) == 0 {
		return
	}
	event.TransientKey = key
	legacy := event
	if event.Kind == "screen_telemetry.updated" {
		if env, ok := event.Payload["envelope"].(interface{ LegacyScreenTelemetry() any }); ok {
			legacy.Payload = maps.Clone(event.Payload)
			legacy.Payload["envelope"] = env.LegacyScreenTelemetry()
		}
	}
	hub.mu.Lock()
	defer hub.mu.Unlock()
	for subscription := range hub.subscribers {
		if _, targeted := targets[subscription.accountID]; !targeted || subscription.dropped {
			continue
		}
		out := event
		if event.Kind == "screen_telemetry.updated" && !subscription.Supports("screen_telemetry_intervals_v1") {
			out = legacy
		}
		hub.deliverCoalescedLocked(subscription, out, key)
	}
}

func (subscription *Subscription) AccountID() string {
	if subscription == nil {
		return ""
	}
	return subscription.accountID
}

// PublishToAccounts delivers a private event only to authenticated connections
// belonging to the supplied accounts. An empty target set never broadcasts.
func (hub *Hub) PublishToAccounts(accountIDs []string, event Event) {
	ctx, cancel := backgroundWriteContext()
	defer cancel()
	_ = hub.publishToAccounts(ctx, accountIDs, event, false)
}
func (hub *Hub) PublishToAccountsContext(ctx context.Context, accountIDs []string, event Event) error {
	return hub.publishToAccounts(ctx, accountIDs, event, false)
}

// PublishToAccountsDurable must persist a private hint before its outbox is
// marked emitted. It succeeds even when no recipient currently has a socket.
func (hub *Hub) PublishToAccountsDurable(ctx context.Context, accountIDs []string, event Event) error {
	return hub.publishToAccounts(ctx, accountIDs, event, true)
}

func (hub *Hub) publishToAccounts(ctx context.Context, accountIDs []string, event Event, requireJournal bool) error {
	if hub == nil || len(accountIDs) == 0 {
		return ErrJournalUnavailable
	}
	hub.publishMu.Lock()
	defer hub.publishMu.Unlock()
	targets := make(map[string]struct{}, len(accountIDs))
	for _, accountID := range accountIDs {
		if accountID != "" {
			targets[accountID] = struct{}{}
		}
	}
	if len(targets) == 0 {
		return ErrJournalUnavailable
	}
	recipients := make([]string, 0, len(targets))
	for accountID := range targets {
		recipients = append(recipients, accountID)
	}
	var err error
	event, err = hub.persist(ctx, event, recipients, requireJournal)
	if err != nil {
		return err
	}
	hub.mu.Lock()
	defer hub.mu.Unlock()
	var saturated bool
	for subscription := range hub.subscribers {
		if _, targeted := targets[subscription.accountID]; !targeted {
			continue
		}
		if subscription.dropped {
			if subscription.AllowsKind(event.Kind) && !subscription.retainCriticalLocked(event) {
				saturated = true
			}
		} else if !hub.deliverLocked(subscription, event) {
			saturated = true
		}
	}
	if saturated {
		return ErrCriticalBackpressure
	}
	return nil
}
