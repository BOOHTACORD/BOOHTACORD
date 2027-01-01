package dispatchvoicesfurevocation

import (
	"context"
	"fmt"
)

const releaseUnattempted = `
WITH remaining AS (
    SELECT * FROM unnest($1::text[], $2::text[]) AS v(lease_id, claim_token)
)
UPDATE voice_sfu_revocations AS revocation
SET claim_token = NULL,
    claimed_at = NULL,
    attempt_count = attempt_count - 1
FROM remaining
WHERE revocation.lease_id = remaining.lease_id::uuid
  AND revocation.claim_token = remaining.claim_token::uuid
  AND revocation.completed_at IS NULL
  AND revocation.attempt_count > 0`

func (repository Repository) ReleaseUnattempted(ctx context.Context, items []Item) error {
	if len(items) == 0 {
		return nil
	}
	leaseIDs := make([]string, 0, len(items))
	claimTokens := make([]string, 0, len(items))
	for _, item := range items {
		leaseIDs = append(leaseIDs, item.LeaseID)
		claimTokens = append(claimTokens, item.ClaimToken)
	}
	if _, err := repository.database.Exec(ctx, releaseUnattempted, leaseIDs, claimTokens); err != nil {
		return fmt.Errorf("release unattempted voice sfu revocations: %w", err)
	}
	return nil
}
