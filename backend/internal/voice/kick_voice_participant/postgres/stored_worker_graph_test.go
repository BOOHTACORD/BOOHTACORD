//go:build tracing_runtime

package kickvoiceparticipantpostgres

import (
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
)

type workerGraphWant struct {
	Trace, Span, Name, CauseTrace, CauseSpan, Attempt, Result, Outcome string
}

const workerAttemptName = "voice.sfu_revocation.attempt"

type tempoEnvelope struct {
	Batches       []tempoGroup
	ResourceSpans []tempoGroup
}
type tempoGroup struct{ ScopeSpans []tempoScope }
type tempoScope struct{ Spans []tempoSpan }
type tempoLink struct{ TraceId, SpanId string }
type tempoValue struct{ StringValue, IntValue string }
type tempoAttr struct {
	Key   string
	Value tempoValue
}
type tempoSpan struct {
	TraceId, SpanId, ParentSpanId, Name string
	Links                               []tempoLink
	Attributes                          []tempoAttr
}

func tempoHex(id string) (string, bool) {
	b, err := base64.StdEncoding.DecodeString(id)
	return hex.EncodeToString(b), err == nil
}

func validHexID(s string, n int) bool {
	_, err := hex.DecodeString(s)
	return err == nil && len(s) == n
}

func matchesWorkerGraph(body []byte, want workerGraphWant) bool {
	if !validHexID(want.Trace, 32) || !validHexID(want.Span, 16) {
		return false
	}
	var env tempoEnvelope
	if json.Unmarshal(body, &env) != nil {
		return false
	}
	var matched tempoSpan
	count := 0
	for _, g := range append(env.Batches, env.ResourceSpans...) {
		for _, sc := range g.ScopeSpans {
			for _, s := range sc.Spans {
				tid, ok1 := tempoHex(s.TraceId)
				sid, ok2 := tempoHex(s.SpanId)
				if s.Name == want.Name && ok1 && ok2 && tid == want.Trace && sid == want.Span {
					count++
					matched = s
				}
			}
		}
	}
	if count != 1 {
		return false
	}
	if want.Name != workerAttemptName {
		return want.Name == "admin.revoke"
	}
	if matched.ParentSpanId != "" || !validHexID(want.CauseTrace, 32) || !validHexID(want.CauseSpan, 16) {
		return false
	}
	if len(matched.Links) != 1 {
		return false
	}
	lt, lok := tempoHex(matched.Links[0].TraceId)
	ls, sok := tempoHex(matched.Links[0].SpanId)
	if !lok || !sok || lt != want.CauseTrace || ls != want.CauseSpan {
		return false
	}
	got := map[string]tempoValue{}
	for _, a := range matched.Attributes {
		switch a.Key {
		case "app.worker.attempt", "app.worker.result", "app.flow.outcome":
			if _, dup := got[a.Key]; dup {
				return false
			}
			got[a.Key] = a.Value
		}
	}
	return len(got) == 3 && got["app.worker.attempt"] == (tempoValue{IntValue: want.Attempt}) &&
		got["app.worker.result"] == (tempoValue{StringValue: want.Result}) &&
		got["app.flow.outcome"] == (tempoValue{StringValue: want.Outcome})
}
