package loginapi

import (
	"context"
	"crypto/sha256"
	"errors"
	"strings"
	"testing"
	"time"

	loginuser "voice-platform/backend/internal/identity/login_user"
	"voice-platform/backend/internal/identity/password"
	failures "voice-platform/backend/internal/identity/track_login_failures"
)

type unavailableStore struct {
	hash            string
	lookup, persist bool
}

func (s unavailableStore) FindByLogin(context.Context, string) (loginuser.Account, error) {
	if s.lookup {
		return loginuser.Account{}, errors.New("synthetic private database failure")
	}
	return loginuser.Account{ID: "synthetic", PasswordHash: s.hash}, nil
}
func (s unavailableStore) Create(context.Context, string, [sha256.Size]byte, time.Time) error {
	if s.persist {
		return errors.New("synthetic private database failure")
	}
	return nil
}

func TestLoginDependencyFailureIsNotACredentialVerdict(t *testing.T) {
	hash, err := password.Hash(context.Background(), "synthetic correct password")
	if err != nil {
		t.Fatal(err)
	}
	for _, lookup := range []bool{false, true} {
		store := unavailableStore{hash: hash, lookup: lookup, persist: !lookup}
		response := loginRequest(NewHandler(loginuser.New(store, store)), "synthetic", "synthetic correct password", "192.0.2.1:1")
		if response.Code != 503 || response.Header().Get("Retry-After") != "1" || len(response.Result().Cookies()) != 0 {
			t.Fatalf("dependency failure status=%d; want cookieless retryable503", response.Code)
		}
		if !strings.Contains(response.Body.String(), `"AUTH_UNAVAILABLE"`) || strings.Contains(response.Body.String(), "private") {
			t.Fatal("unsafe public error")
		}
	}
}

func TestTimeoutDoesNotChargeCredentialFailureBudget(t *testing.T) {
	for _, transient := range []error{context.DeadlineExceeded, context.Canceled, loginuser.ErrUnavailable} {
		t.Run(transient.Error(), func(t *testing.T) {
			budget, err := failures.New(failures.Config{Limit: 1, Window: time.Minute, Capacity: 4})
			if err != nil {
				t.Fatal(err)
			}
			calls := 0
			handler := NewHandlerWithAdmissionAndFailures(loginerFunc(func(context.Context, loginuser.Input) (loginuser.Result, error) {
				calls++
				if calls == 1 {
					return loginuser.Result{}, transient
				}
				return loginuser.Result{Token: "synthetic", ExpiresAt: time.Now().Add(time.Hour)}, nil
			}), nil, budget)
			if got := loginRequest(handler, "synthetic", "synthetic", "192.0.2.1:1"); got.Code != 503 {
				t.Fatal(got.Code)
			}
			if got := loginRequest(handler, "synthetic", "synthetic", "192.0.2.1:1"); got.Code != 204 || calls != 2 {
				t.Fatal("infrastructure failure became an invalid-password lockout")
			}
		})
	}
}
