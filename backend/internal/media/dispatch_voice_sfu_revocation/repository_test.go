package dispatchvoicesfurevocation

import (
	"context"
	"reflect"
	"strings"
	"testing"
)

func TestRepositoryClaimsPendingItemsWithDurableExclusiveToken(t *testing.T) {
	database := &fakeDatabase{rows: &fakeRows{values: [][]string{{"11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"}}}}
	items, err := NewRepository(database).Claim(context.Background(), 1)
	if err != nil || len(items) != 1 || items[0].LeaseID == "" || items[0].ChannelID == "" || items[0].ClaimToken == "" {
		t.Fatalf("Claim() items = %#v, error = %v", items, err)
	}
	for _, fragment := range []string{"completed_at IS NULL", "FOR UPDATE SKIP LOCKED", "claim_token = $2", "attempt_count = attempt_count + 1", "claimed_at = now()"} {
		if !strings.Contains(database.query, fragment) {
			t.Fatalf("claim query lacks %q", fragment)
		}
	}
}

func TestRepositoryConfirmAndRetryRequireClaimToken(t *testing.T) {
	database := &fakeDatabase{}
	repository := NewRepository(database)
	item := Item{LeaseID: "11111111-1111-4111-8111-111111111111", ChannelID: "22222222-2222-4222-8222-222222222222", ClaimToken: "33333333-3333-4333-8333-333333333333"}
	if err := repository.Confirm(context.Background(), item); err != nil {
		t.Fatalf("Confirm() error = %v", err)
	}
	if !strings.Contains(database.executions[0], "claim_token = $2") || !strings.Contains(database.executions[0], "completed_at = now()") {
		t.Fatalf("confirm statement = %q", database.executions[0])
	}
	if err := repository.Retry(context.Background(), item, "SFU_UNAVAILABLE"); err != nil {
		t.Fatalf("Retry() error = %v", err)
	}
	if !strings.Contains(database.executions[1], "next_attempt_at = now() + interval '15 seconds'") || !strings.Contains(database.executions[1], "last_error_code = $3") {
		t.Fatalf("retry statement = %q", database.executions[1])
	}
}

func TestReleaseUnattemptedMatchesClaimsAndPreservesRetrySchedule(t *testing.T) {
	database := &fakeDatabase{}
	second := testItem
	second.LeaseID = "44444444-4444-4444-8444-444444444444"
	second.ClaimToken = "55555555-5555-4555-8555-555555555555"
	if err := NewRepository(database).ReleaseUnattempted(context.Background(), []Item{testItem, second}); err != nil {
		t.Fatal(err)
	}
	statement := database.executions[0]
	for _, required := range []string{"revocation.lease_id = remaining.lease_id", "revocation.claim_token = remaining.claim_token", "revocation.completed_at IS NULL", "attempt_count = attempt_count - 1", "claim_token = NULL", "claimed_at = NULL"} {
		if !strings.Contains(statement, required) {
			t.Errorf("release query lacks %q", required)
		}
	}
	if strings.Contains(statement, "next_attempt_at") || strings.Contains(statement, "last_error_code") {
		t.Fatal("releasing an unattempted claim changed its retry schedule or error")
	}
	want := []any{[]string{testItem.LeaseID, second.LeaseID}, []string{testItem.ClaimToken, second.ClaimToken}}
	if !reflect.DeepEqual(database.executionArguments[0], want) {
		t.Fatal("release query lost lease-to-claim association")
	}
}

type fakeDatabase struct {
	rows               *fakeRows
	query              string
	executions         []string
	executionArguments [][]any
}

func (database *fakeDatabase) Query(_ context.Context, statement string, _ ...any) (Rows, error) {
	database.query = statement
	return database.rows, nil
}

func (database *fakeDatabase) Exec(_ context.Context, statement string, args ...any) (int64, error) {
	database.executions = append(database.executions, statement)
	database.executionArguments = append(database.executionArguments, args)
	return 1, nil
}

type fakeRows struct {
	values [][]string
	index  int
}

func (rows *fakeRows) Next() bool { return rows.index < len(rows.values) }
func (rows *fakeRows) Scan(destinations ...any) error {
	for index, value := range rows.values[rows.index] {
		*destinations[index].(*string) = value
	}
	rows.index++
	return nil
}
func (rows *fakeRows) Close()     {}
func (rows *fakeRows) Err() error { return nil }
