package dispatchvoicesfurevocation

import (
	"context"
	"errors"
	"fmt"
)

var ErrPending = errors.New("voice sfu revocation pending")

type Store interface {
	Claim(context.Context, int) ([]Item, error)
	Confirm(context.Context, Item) error
	Retry(context.Context, Item, string) error
	ReleaseUnattempted(context.Context, []Item) error
}

type Remover interface {
	Remove(context.Context, string, string) error
}

type Result struct {
	Confirmed int
	Pending   int
}

type Service struct {
	store   Store
	remover Remover
}

func New(store Store, remover Remover) Service { return Service{store: store, remover: remover} }

func (service Service) Dispatch(ctx context.Context, limit int) (Result, error) {
	items, err := service.store.Claim(ctx, limit)
	if err != nil {
		return Result{}, fmt.Errorf("claim voice sfu revocations: %w", err)
	}
	var result Result
	for index, item := range items {
		if err := ctx.Err(); err != nil {
			return result, errors.Join(err, service.releaseUnattempted(ctx, items[index:]))
		}
		confirmed, err := service.attempt(ctx, item)
		if err != nil {
			return result, errors.Join(fmt.Errorf("process voice sfu revocation: %w", err), service.releaseUnattempted(ctx, items[index+1:]))
		}
		if confirmed {
			result.Confirmed++
		} else {
			result.Pending++
		}
	}
	if result.Pending > 0 {
		return result, ErrPending
	}
	return result, nil
}

func (service Service) releaseUnattempted(ctx context.Context, items []Item) error {
	if len(items) == 0 {
		return nil
	}
	cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), dispatchTimeout)
	defer cancel()
	return service.store.ReleaseUnattempted(cleanup, items)
}
