"""Describe source-level telemetry delivery boundaries without runtime claims."""


def delivery(transport):
    return {'transport': transport, 'runtime_status': 'NOT_RUN',
            'boundary': ('private API registry /metrics only; not automatically delivered to Collector' if transport == 'private-prometheus'
                         else 'API OTLP -> Collector -> Prometheus exporter -> private Prometheus; client spans additionally pass authenticated sanitizing relay'),
            'proof': 'Source contract only. Final-SHA evidence must name stored series/trace, versions, source and result independently.'}
