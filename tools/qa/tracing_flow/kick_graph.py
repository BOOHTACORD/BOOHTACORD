"""Pure verification of the admin voice-kick graph: receipt, SQL row, Tempo trace, worker trace."""
import base64
import re

_TRACEPARENT = re.compile(r"^00-([0-9a-f]{32})-([0-9a-f]{16})-01$")
_WORKER_RESULTS = ("sfu_api_ack", "participant_absent")

ROUTE = "POST /api/v1/admin/accounts/{accountID}/voice-kick"


def _hex(value):
    return base64.b64decode(value or "", validate=True).hex()


def _spans(doc):
    for batch in doc.get("resourceSpans") or doc.get("batches") or []:
        service = _attrs(batch["resource"]).get("service.name")
        for scope in batch.get("scopeSpans", []):
            for span in scope.get("spans", []):
                yield dict(span, service=service)


def _attrs(item):
    out = {}
    for entry in item.get("attributes") or []:
        value = entry.get("value") or {}
        if "stringValue" in value:
            out[entry["key"]] = value["stringValue"]
        elif "intValue" in value:
            out[entry["key"]] = int(value["intValue"])
    return out

def _one(items, reason):
    if len(items) != 1:
        raise ValueError(reason)
    return items[0]


def verify_graph(receipt, row, trace, worker):
    receipt = receipt or {}
    row = row or {}
    match = _TRACEPARENT.fullmatch(str(receipt.get("traceparent") or ""))
    if not match:
        raise ValueError("bad-traceparent")
    trace_hex, span_hex = match.group(1).lower(), match.group(2).lower()
    actor, target = receipt.get("actor"), receipt.get("target")
    if not isinstance(actor, str) or not isinstance(target, str) or not target or not actor or actor == target:
        raise ValueError("bad-actor-target")
    if receipt.get("denied") != 403 or receipt.get("revoked") != 1 or receipt.get("disconnected") is not True:
        raise ValueError("bad-receipt-result")
    if row.get("actor") != actor or row.get("target") != target:
        raise ValueError("row-identity-mismatch")
    if row.get("completed") is not True or row.get("emitted") is not True or row.get("attempts") != 1:
        raise ValueError("row-state-mismatch")
    cause = row.get("cause") or {}
    if cause.get("version") != 1:
        raise ValueError("row-cause-version")
    spans = list(_spans(trace or {}))
    if any(_hex(s.get("traceId")) != trace_hex or len(_hex(s.get("spanId"))) != 16 for s in spans):
        raise ValueError("foreign-trace-or-invalid-span")
    client = _one([s for s in spans if s.get("name") == "api.request"
                   and s["service"] == "boohtacord-web" and _hex(s.get("spanId")) == span_hex],
                  "client-span-missing-or-ambiguous")
    client_id = _hex(client.get("spanId"))
    post = _one([s for s in spans if _hex(s.get("parentSpanId")) == client_id
                 and any(e.get("name") == "app.admin.voice.kicked" for e in s.get("events") or [])],
                "post-span-missing-or-ambiguous")
    post_attrs = _attrs(post)
    if post["service"] != "boohtacord-api" or post.get("name") != ROUTE or post_attrs.get("http.route") != ROUTE:
        raise ValueError("post-route-mismatch")
    if post_attrs.get("http.response.status_code") != 200 or post_attrs.get("user.id") != actor:
        raise ValueError("post-attrs-mismatch")
    session = post_attrs.get("session.id")
    if not session:
        raise ValueError("post-session-missing")
    revoke = _one([s for s in spans if s.get("name") == "voice.revoke.server"], "revoke-span-missing-or-ambiguous")
    revoke_attrs = _attrs(revoke)
    if revoke["service"] != "boohtacord-api" or _hex(revoke.get("parentSpanId")) != _hex(post.get("spanId")):
        raise ValueError("revoke-parent-mismatch")
    if revoke_attrs.get("app.flow.outcome") != "success" or revoke_attrs.get("app.provenance") != "server_confirmed":
        raise ValueError("revoke-attrs-mismatch")
    if revoke_attrs.get("user.id") != actor or revoke_attrs.get("session.id") != session:
        raise ValueError("revoke-session-mismatch")
    stages = [(_attrs(e).get("app.flow.stage"), _attrs(e).get("app.flow.outcome"))
                    for e in revoke.get("events") or [] if e.get("name") == "app.server.stage"]
    if stages != [("commit", "success"), ("enqueue", "success")]:
        raise ValueError("revoke-stage-mismatch")
    revoke_trace, revoke_span = _hex(revoke.get("traceId")), _hex(revoke.get("spanId"))
    if cause.get("trace_id") != revoke_trace or cause.get("span_id") != revoke_span:
        raise ValueError("row-cause-mismatch")
    attempt = _one([s for s in _spans(worker or {}) if s.get("name") == "voice.sfu_revocation.attempt"],
                   "worker-span-missing-or-ambiguous")
    attempt_attrs = _attrs(attempt)
    if attempt["service"] != "boohtacord-api" or len(_hex(attempt.get("traceId"))) != 32:
        raise ValueError("worker-source-mismatch")
    if len(_hex(attempt.get("spanId"))) != 16 or attempt_attrs.get("app.provenance") != "server_confirmed":
        raise ValueError("worker-source-mismatch")
    if _hex(attempt.get("parentSpanId")) != "" or _hex(attempt.get("traceId")) == revoke_trace:
        raise ValueError("worker-trace-mismatch")
    links = attempt.get("links") or []
    if len(links) != 1 or _hex(links[0].get("traceId")) != revoke_trace or _hex(links[0].get("spanId")) != revoke_span:
        raise ValueError("worker-link-mismatch")
    if attempt_attrs.get("app.worker.attempt") != 1 or attempt_attrs.get("app.worker.result") not in _WORKER_RESULTS \
            or attempt_attrs.get("app.flow.outcome") != "success":
        raise ValueError("worker-attrs-mismatch")
    return True
