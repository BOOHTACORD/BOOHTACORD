"""Fail closed when the operator map loses a flow or its exact source baseline."""
import json
import re
from pathlib import Path
from .anchors import ANCHORS, FORBIDDEN

DOCUMENT = "docs/operations/oncall-integrations.md"
FLOWS = {"PostgreSQL", "RoomService", "LiveKit/TURN", "Caddy/admission", "OTLP/Tempo", "Attachments", "Realtime/WebSocket"}
REQUIRED = (
    "fsync без отдельного предела", "Production outage matrix: NOT_RUN", "200 ready", "503 degraded",
    "ADMINISTRATOR", "no-store", "liveness", "не доказывает", "не настроен", "ACL",
)


def poc_results(text, root):
    rows = [line for line in text.splitlines() if line.startswith("- POC-03")]
    if len(rows) < 2:
        return ["missing POC-03 history"]
    errors = []
    for row in rows:
        match = re.fullmatch(
            r"- POC-03 · (\d{4}-\d{2}-\d{2}) · ([A-Z_]+) · `([a-f0-9]{8,40})` · "
            r"\[протокол\]\(\.\./\.\./(evidence/poc-03/[\w.-]+\.json)\) · (.{15,})", row)
        if not match:
            errors.append("missing POC-03 receipt, date, revision or scope")
            continue
        date, status, revision, path, scope = match.groups()
        try:
            receipt = json.loads((root / path).read_text(encoding="utf-8"))
            observed = receipt.get("observed_at") or receipt.get("started_at", "")
            source = receipt.get("source_commit") or receipt.get("source", "")
            if (receipt.get("status") != status or date != observed[:10] or not source.startswith(revision)
                    or (receipt.get("issue") == 59 and "два браузерных клиента" not in scope)):
                errors.append("POC-03 result differs from receipt")
        except (OSError, ValueError):
            errors.append("unavailable POC-03 receipt")
    return errors


def validate_document(text, root=Path(__file__).resolve().parents[3]):
    errors, found = poc_results(text, root), []
    rows = [line for line in text.splitlines() if line.startswith("| ")]
    for row in rows:
        cells = [cell.strip() for cell in row.strip("|").split("|")]
        if cells[0] in FLOWS:
            found.append(cells[0])
            if len(cells) != 8 or any(not cell for cell in cells):
                errors.append("incomplete flow columns: " + cells[0])
            elif not all("[" in cells[index] and "](" in cells[index] for index in (4, 6, 7)):
                errors.append("missing signal/runbook/evidence link: " + cells[0])
            elif "../../backend/" not in row and "../../deploy/" not in row and "../../clients/" not in row:
                errors.append("missing exact source link: " + cells[0])
    if len(found) != len(FLOWS) or set(found) != FLOWS:
        errors.append("expected exactly seven unique integration boundaries")
    for phrase in {*REQUIRED, *(phrase for _, _, phrase in ANCHORS)}:
        if phrase not in text:
            errors.append("missing documented semantic: " + phrase)
    return errors


def validate(root):
    errors = validate_document((root / DOCUMENT).read_text(encoding="utf-8"), root)
    sources = {}
    for path in {*(path for path, _, _ in ANCHORS), *(path for path, _ in FORBIDDEN)}:
        try:
            sources[path] = (root / path).read_text(encoding="utf-8")
        except FileNotFoundError:
            errors.append("missing source: " + path)
            sources[path] = ""
    errors += ["source drift: " + path for path, anchor, _ in ANCHORS if anchor not in sources[path]]
    errors += ["new timeout/retry/transport configuration: " + path for path, anchor in FORBIDDEN if anchor in sources[path]]
    return errors


def main():
    errors = validate(Path(__file__).resolve().parents[3])
    if errors:
        raise ValueError("\n".join(sorted(set(errors))))
    print("On-call integration map: seven boundaries and source deadlines PASS")


if __name__ == "__main__":
    main()
