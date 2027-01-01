"""Schedule independent conversation heads without bypassing uncertain writes."""
import json
import time


def defer(store, job, reason):
    with store.lock, store.db:
        # A lost POST transitions pending -> uncertain. The first lookup
        # should run immediately instead of waiting for a delivery retry.
        store.db.execute("""INSERT OR REPLACE INTO retries
                          SELECT id,?,? FROM jobs WHERE id=? AND state=?""",
                         (reason, int(time.time()) + 60, job['id'], job['state']))


def pending(store, ready):
    # Rank only the oldest unfinished job per chat. A deferred head must
    # still block later messages even when it isn't eligible in this cycle.
    query = """
        WITH heads AS (
            SELECT j.*,c.issue AS existing_issue,r.reason,r.due,
                row_number() OVER (PARTITION BY j.tenant,j.conversation ORDER BY j.id) AS position
            FROM jobs j LEFT JOIN conversations c USING(tenant,conversation)
            LEFT JOIN retries r ON r.job=j.id
            WHERE j.state IN ('pending','uncertain')
        ), eligible AS (
            SELECT *, row_number() OVER (
                PARTITION BY state ORDER BY coalesce(due,created),id
            ) AS slot FROM heads WHERE position=1 AND (?=0 OR due IS NULL OR due<=?)
        )
        SELECT * FROM eligible WHERE (?=0 OR slot<=10)
        ORDER BY CASE WHEN ? AND state='uncertain' THEN 0 ELSE 1 END,
                 CASE WHEN ? THEN slot END, id LIMIT 20
    """
    with store.lock, store.db:
        # Repair old journals containing a pending operation from a previous
        # privacy notice. Uncertain writes still require marker reconciliation.
        if ready:
            store.db.execute("""UPDATE jobs SET state='cancelled' WHERE state='pending'
                              AND json_extract(payload,'$.consent_version')<>?""", (store.notice(),))
        parameters = (ready, int(time.time()), ready, ready, ready)
        return [dict(row) for row in store.db.execute(query, parameters)]


def reply_page(rows):
    # The bridge decodes up to 1 MB. Reserve room for the envelope and one repair.
    page, remaining = [], 998_000
    for row in rows:
        item = dict(row)
        remaining -= len(json.dumps(item, ensure_ascii=True)) + 2
        if remaining < 0:
            break
        page.append(item)
    return page
