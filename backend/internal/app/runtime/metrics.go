package app

import (
	"context"
	"log/slog"
	"voice-platform/backend/internal/app/lifecycle"
	"voice-platform/backend/internal/app/telemetry"
	runtimeconfig "voice-platform/backend/internal/config/runtime"
	"voice-platform/backend/internal/database/pool"
	admitlogin "voice-platform/backend/internal/identity/admit_login"
	"voice-platform/backend/internal/identity/password"
	failures "voice-platform/backend/internal/identity/track_login_failures"
	httpmetrics "voice-platform/backend/internal/observability/http_metrics"
	ratelimit "voice-platform/backend/internal/security/rate_limit"
)

func configureObservability(ctx context.Context, configuration runtimeconfig.Config, poolMetrics *pool.Metrics, resources *lifecycle.Stack) (*httpmetrics.Recorder, error) {
	stopTelemetry, err := telemetry.Start(ctx)
	if err != nil {
		slog.Warn("telemetry provider unavailable; application continues")
	} else {
		resources.Add(stopTelemetry)
	}
	resources.Add(func(context.Context) error { return poolMetrics.StopExport() })
	// Construct recorder instruments after starting the provider so their
	// initial zero-valued outcome series reach OTLP even before any requests.
	metrics := httpmetrics.New()
	if err := metrics.RegisterCollector(ratelimit.NewCollector(map[string]*ratelimit.Limiter{
		"registration": configuration.RegistrationLimiter, "login_source": configuration.LoginLimiter, "login_deployment": configuration.LoginDeploymentLimiter,
		"password_reset": configuration.PasswordResetLimiter,
		"upload_source":  configuration.UploadLimiter, "upload_account": configuration.UploadAccountLimiter,
		"upload_deployment": configuration.UploadDeploymentLimiter, "telemetry": configuration.TelemetryLimiter,
	})); err != nil {
		return nil, err
	}
	if err := metrics.RegisterCollector(admitlogin.NewCollector(configuration.LoginAdmission)); err != nil {
		return nil, err
	}
	if err := metrics.RegisterCollector(failures.NewCollector(configuration.LoginFailures)); err != nil {
		return nil, err
	}
	if err := metrics.RegisterCollector(password.NewCollector()); err != nil {
		return nil, err
	}
	if err := metrics.RegisterCollector(poolMetrics); err != nil {
		return nil, err
	}
	return metrics, nil
}
