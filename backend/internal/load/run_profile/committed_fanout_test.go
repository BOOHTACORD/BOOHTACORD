package run_profile

import (
	"context"
	"encoding/json"
	"github.com/coder/websocket"
	"github.com/google/uuid"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"voice-platform/backend/internal/load/exercise_actor"
	"voice-platform/backend/internal/load/record_results"
	"voice-platform/backend/internal/load/validate_target"
)

func TestCommittedFanoutSurvivesFaultPhaseDeadline(t *testing.T) { checkCommittedFanout(t, true) }
func TestMissingCommittedFanoutStillFails(t *testing.T)          { checkCommittedFanout(t, false) }
func checkCommittedFanout(t *testing.T, deliver bool) {
	parent, stop := context.WithTimeout(t.Context(), 2*time.Second)
	defer stop()
	work, cancel := context.WithCancel(parent)
	defer cancel()
	release := make(chan struct{})
	committed := make(chan struct{})
	socketDone := make(chan struct{})
	messageID := uuid.NewString()
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/v1/realtime" {
			c, e := websocket.Accept(w, r, nil)
			if e != nil {
				return
			}
			defer c.CloseNow()
			defer close(socketDone)
			for _, kind := range []string{"connection.ready", "presence.snapshot"} {
				raw, _ := json.Marshal(map[string]any{"kind": kind})
				c.Write(parent, websocket.MessageText, raw)
			}
			select {
			case <-parent.Done():
				return
			case <-release:
			}
			if deliver {
				raw, _ := json.Marshal(map[string]any{"kind": "message.created", "event_id": uuid.NewString(), "payload": map[string]string{"message_id": messageID}})
				c.Write(parent, websocket.MessageText, raw)
			}
			c.Read(parent)
			return
		}
		if r.Method == "POST" && strings.HasSuffix(r.URL.Path, "/messages") {
			w.WriteHeader(201)
			json.NewEncoder(w).Encode(map[string]string{"id": messageID})
			return
		}
		w.WriteHeader(200)
		w.Write([]byte(`{}`))
	}))
	defer server.Close()
	runner := &Runner{Profile: "faults", results: record_results.New()}
	manifest := validate_target.Manifest{Origin: server.URL, Text: uuid.NewString(), MaxRequests: 100, Voice: []string{uuid.NewString()}, Accounts: []validate_target.Account{{ID: uuid.NewString()}}}
	actor := exercise_actor.New(manifest, 0, runner.results, &runner.budget)
	actor.Client = server.Client()
	actor.Client.Transport = afterCommitTransport{actor.Client.Transport, cancel, committed}
	defer actor.Socket.Close()
	runner.actors = []*exercise_actor.Actor{actor}
	if err := actor.Socket.Connect(parent, actor.Client, server.URL, false); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- runner.exercise(parent, work, "spike", 1, 0) }()
	select {
	case <-committed:
	case <-parent.Done():
		t.Fatal("missing201")
	}
	if deliver {
		select {
		case <-done:
			t.Fatal("phase deadline falsely rejected a committed delivery")
		case <-time.After(20 * time.Millisecond):
		}
		close(release)
	} else {
		stop()
		close(release)
	}
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("unbounded committed observation")
	}
	summary := runner.results.Snapshot()["fanout"]
	if summary.Count != 1 || (deliver && summary.Errors != 0) || (!deliver && summary.Errors != 1) {
		t.Fatalf("incorrect fanout criterion: %+v", summary)
	}
}
