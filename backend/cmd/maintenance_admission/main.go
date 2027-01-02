package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"voice-platform/backend/internal/database/pool"
	maintenanceadmission "voice-platform/backend/internal/maintenance/admission"
	maintenancepostgres "voice-platform/backend/internal/maintenance/admission/postgres"
)

type admissionMode int

const (
	enable admissionMode = iota
	disable
	enableIfOpen
)

// Paired with deploy-images.sh and the rollback controller's pre-switch refusal.
const admissionNotAcquired = 76

func main() {
	mode, err := parseMode(os.Args[1:])
	if err != nil {
		fmt.Fprintln(os.Stderr, "usage: maintenance-admission --enable [--if-open] | --disable")
		os.Exit(2)
	}
	openContext, cancelOpen := context.WithTimeout(context.Background(), 30*time.Second)
	database, err := openDatabaseWithRetry(openContext, os.Getenv("DATABASE_URL"), 5, 2*time.Second, pool.Open)
	cancelOpen()
	if err != nil {
		fmt.Fprintf(os.Stderr, "could not open database (%s)\n", databaseOpenErrorClass(err))
		os.Exit(1)
	}
	defer database.Close()
	repository := maintenancepostgres.New(maintenancepostgres.NewPoolDatabase(database))
	if mode == enableIfOpen {
		var acquired bool
		acquired, err = repository.TryEnable(context.Background())
		if err == nil && !acquired {
			fmt.Fprintln(os.Stderr, "Maintenance admission was not acquired. Check the existing gate before retrying.")
			os.Exit(admissionNotAcquired)
		}
	} else {
		err = maintenanceadmission.New(repository).Set(context.Background(), mode == enable)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "could not change maintenance admission")
		os.Exit(1)
	}
	if mode != disable {
		fmt.Println("Maintenance admission enabled.")
		return
	}
	fmt.Println("Maintenance admission disabled.")
}

func openDatabaseWithRetry(
	ctx context.Context,
	databaseURL string,
	retries int,
	retryDelay time.Duration,
	open func(context.Context, string) (*pgxpool.Pool, error),
) (*pgxpool.Pool, error) {
	if retries < 0 {
		retries = 0
	}
	for attempt := 0; ; attempt++ {
		database, err := open(ctx, databaseURL)
		if err == nil {
			return database, nil
		}
		if attempt >= retries || ctx.Err() != nil || !strings.HasPrefix(err.Error(), "ping postgres:") {
			return nil, err
		}
		timer := time.NewTimer(retryDelay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return nil, err
		case <-timer.C:
		}
	}
}

func databaseOpenErrorClass(err error) string {
	switch {
	case errors.Is(err, pool.ErrDatabaseURLRequired):
		return "DATABASE_URL missing"
	case strings.HasPrefix(err.Error(), "open postgres pool:"):
		return "configuration"
	case strings.HasPrefix(err.Error(), "ping postgres:"):
		return "connection"
	default:
		return "unknown"
	}
}

func parseMode(arguments []string) (admissionMode, error) {
	if len(arguments) == 2 && arguments[0] == "--enable" && arguments[1] == "--if-open" {
		return enableIfOpen, nil
	}
	if len(arguments) == 1 {
		switch arguments[0] {
		case "--enable":
			return enable, nil
		case "--disable":
			return disable, nil
		}
	}
	return 0, errors.New("invalid maintenance mode")
}
