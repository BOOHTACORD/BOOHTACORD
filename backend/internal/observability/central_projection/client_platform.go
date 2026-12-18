package centralprojection

import flow "voice-platform/backend/internal/observability/flow_contract"

// Client runtime is distinct from the resource's producer service. Never copy
// arbitrary resource metadata or infer a client platform from an API service.
func validClientPlatform(value string) bool {
	return flow.ValidClientPlatform(value)
}
