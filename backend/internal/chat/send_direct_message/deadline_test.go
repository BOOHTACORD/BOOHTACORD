package senddirectmessage

import (
	"context"
	"testing"
	"time"
)

type deadlineStore struct{ t *testing.T }

func (s deadlineStore) Send(ctx context.Context, _ Request) (Result, error) {
	end, ok := ctx.Deadline()
	if !ok || time.Until(end) > 5*time.Second || time.Until(end) <= 0 {
		s.t.Fatalf("message write must have <=5s deadline")
	}
	return Result{}, nil
}
func TestWriteHasBoundedDatabaseLifetime(t *testing.T) {
	for _, earlier := range []bool{false, true} {
		ctx := context.Background()
		var cancel context.CancelFunc
		if earlier {
			ctx, cancel = context.WithTimeout(ctx, time.Second)
			defer cancel()
		}
		_, err := New(deadlineStore{t}).Send(ctx, Input{ActorID: "a1b4cc4a-2f12-4c7e-8f18-9d6dba5c6610", DirectMessageID: "b1b4cc4a-2f12-4c7e-8f18-9d6dba5c6610", ClientMessageID: "c1b4cc4a-2f12-4c7e-8f18-9d6dba5c6610", Body: "synthetic"})
		if err != nil {
			t.Fatal(err)
		}
	}
}
