package httpmetrics

import (
	"net/http"
	observehttp "voice-platform/backend/internal/observability/observe_http_requests"
	incident "voice-platform/backend/internal/observability/observe_incidents"
	rosterdependency "voice-platform/backend/internal/observability/roster_dependency_metrics"
	rosterws "voice-platform/backend/internal/observability/roster_ws_metrics"

	"github.com/prometheus/client_golang/prometheus"
	"go.opentelemetry.io/otel"
	"go.opentelemetry.io/otel/metric"
)

type Recorder struct {
	rosterDependencies             *rosterdependency.Metrics
	rosterWS                       *rosterws.Metrics
	guildLifecycle                 *guildLifecycleMetrics
	attachmentFilesystemRegistered bool
	clientScreen                   *clientScreenMetrics
	clientUpdates                  *clientUpdateMetrics
	voiceMediaRegistered           bool
	routeRequests                  *observehttp.Metrics
	eventDeliveryLatency           prometheus.Histogram
	eventStages                    *prometheus.HistogramVec
	handler                        http.Handler
	reconnectOutcomes              *prometheus.CounterVec
	reconnectOutcomesExport        metric.Int64Counter
	maintenanceReads               *prometheus.CounterVec
	registry                       *prometheus.Registry
	resourceRegistry               *prometheus.Registry
	realtime                       *realtimeConnections
	capabilities                   *realtimeCapabilities
	roster                         *voiceRosterMetrics
	uploadFailures                 *uploadFailureMetrics
	voiceSFURevocations            *prometheus.CounterVec
	voiceSFURevocationsExport      metric.Int64Counter
}

func New() *Recorder {
	guildLifecycle := newGuildLifecycleMetrics()
	registry := prometheus.NewRegistry()
	registry.MustRegister(prometheus.NewGoCollector(), prometheus.NewProcessCollector(prometheus.ProcessCollectorOpts{}))
	resourceRegistry := prometheus.NewRegistry()
	resourceRegistry.MustRegister(prometheus.NewProcessCollector(prometheus.ProcessCollectorOpts{}))
	routeRequests := observehttp.New(registry)
	voiceSFURevocations := prometheus.NewCounterVec(prometheus.CounterOpts{
		Name: "voice_platform_voice_sfu_revocations_total",
		Help: "Durable SFU revocation dispatch outcomes.",
	}, []string{"outcome"})
	realtime := newRealtimeConnections()
	capabilities := newRealtimeCapabilities(registry)
	maintenanceReads := newMaintenanceReads()
	registry.MustRegister(maintenanceReads)
	reconnectOutcomes := newRealtimeReconnectOutcomes()
	meter := otel.Meter("voice-platform/http-metrics")
	reconnectOutcomesExport, _ := meter.Int64Counter("voice_platform_realtime_reconnect_outcomes_total")
	voiceSFURevocationsExport, _ := meter.Int64Counter("voice_platform_voice_sfu_revocations_total")
	eventDeliveryLatency := newRealtimeEventDeliveryLatency()
	eventStages := newRealtimeStages()
	registry.MustRegister(eventStages)
	uploadFailures := newUploadFailureMetrics()
	clientScreen := newClientScreenMetrics()
	clientUpdates := newClientUpdateMetrics()
	roster := newVoiceRosterMetrics()
	registry.MustRegister(voiceSFURevocations, realtime.active, realtime.total, realtime.ready, realtime.revalidation, realtime.revalidationFailures, realtime.rejected, reconnectOutcomes, eventDeliveryLatency, uploadFailures.total, clientScreen.total, clientScreen.fps, clientScreen.bitrate, roster.snapshots, roster.failures, roster.duration, roster.rooms, clientUpdates.checks, clientUpdates.reloads, clientUpdates.valid, clientUpdates.lastSuccess, clientUpdates.revision)
	registry.MustRegister(clientScreen.qualityMetrics.collectors()...)
	registry.MustRegister(guildLifecycle.settings, guildLifecycle.welcome, roster.calls, incident.Default)
	return &Recorder{maintenanceReads: maintenanceReads, rosterDependencies: rosterdependency.New(registry), rosterWS: rosterws.New(registry), guildLifecycle: guildLifecycle, clientScreen: clientScreen, clientUpdates: clientUpdates, routeRequests: routeRequests, eventDeliveryLatency: eventDeliveryLatency, eventStages: eventStages, handler: resourceView(registry, resourceRegistry), reconnectOutcomes: reconnectOutcomes, reconnectOutcomesExport: reconnectOutcomesExport, realtime: realtime, capabilities: capabilities, roster: roster, registry: registry, resourceRegistry: resourceRegistry, uploadFailures: uploadFailures, voiceSFURevocations: voiceSFURevocations, voiceSFURevocationsExport: voiceSFURevocationsExport}
}

func (recorder *Recorder) RegisterCollector(collector prometheus.Collector) error {
	return recorder.registry.Register(collector)
}

func (recorder *Recorder) Handler() http.Handler { return recorder.handler }
