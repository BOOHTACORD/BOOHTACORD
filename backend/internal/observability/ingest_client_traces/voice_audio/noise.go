package voiceaudio

import commonpb "go.opentelemetry.io/proto/otlp/common/v1"

// Noise fields are fixed vocabularies; missing fields remain unknown.
func cleanNoise(input []*commonpb.KeyValue, values map[string]string) {
	valid := map[string]map[string]bool{
		"noise.status":    {"active": true, "error": true, "fallback": true, "fallback_failed": true},
		"noise.reason":    {"unsupported": true, "sample-rate": true, "asset-load": true, "init-timeout": true, "processor-error": true, "overload": true, "release-disabled": true, "other": true},
		"noise.processed": {"yes": true, "no": true}, "noise.underrun": {"yes": true, "no": true},
		"noise.overrun": {"yes": true, "no": true}, "noise.processor_error": {"yes": true, "no": true}, "noise.fallback_frames": {"yes": true, "no": true},
	}
	engine := false
	for _, a := range input {
		if a != nil && a.Value != nil && a.Key == "noise.engine" && a.Value.GetStringValue() == "rnnoise" {
			engine = true
		}
	}
	if !engine {
		return
	}
	values["noise.engine"] = "rnnoise"
	for _, a := range input {
		if a != nil && a.Value != nil && valid[a.Key][a.Value.GetStringValue()] {
			values[a.Key] = a.Value.GetStringValue()
		}
	}
}
