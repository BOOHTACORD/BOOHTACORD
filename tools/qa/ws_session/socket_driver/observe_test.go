package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestUnavailableIsNotAnEmptySuccessfulRoster(t *testing.T) {
	p := &peer{kinds: map[string]int{}}
	p.observe([]byte(`{"kind":"voice.roster.snapshot.v2","payload":{"channels":[{"participants":[{"account_id":"synthetic-private-actor"}]}]}}`))
	p.observe([]byte(`{"kind":"voice.roster.unavailable.v2","payload":{"code":"temporarily_unavailable"}}`))
	if len(p.samples) != 2 || p.samples[0].Participants != 1 || p.samples[0].Unavailable || !p.samples[1].Unavailable {
		t.Fatal("roster states were conflated")
	}
	peers = []*peer{p}
	defer func() { peers = nil }()
	raw, _ := json.Marshal(snapshots(nil))
	if strings.Contains(string(raw), "synthetic-private-actor") {
		t.Fatal("private roster identity escaped observation")
	}
}

func TestUnknownKindsDoNotCreateUnboundedLabels(t *testing.T) {
	p := &peer{kinds: map[string]int{}}
	p.observe([]byte(`{"kind":"untrusted-arbitrary-label","payload":{}}`))
	if len(p.kinds) != 1 || p.kinds["other"] != 1 {
		t.Fatal("unexpected kind exported as label")
	}
}
