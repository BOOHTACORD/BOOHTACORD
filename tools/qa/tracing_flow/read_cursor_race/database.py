"""Read the owned database without emitting cursor or message identifiers."""
import json
import re

from ..kick_readback import sql

UUID = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}')


def checked_uuid(value):
    if not isinstance(value, str) or not UUID.fullmatch(value):
        raise RuntimeError('invalid-cursor-witness-id')
    return value


def cursor_snapshot(stack, reader, channel, deleted):
    reader, channel, deleted = map(checked_uuid, (reader, channel, deleted))
    query = f"""SELECT json_build_object(
        'cursor', (SELECT message_id::text FROM channel_read_cursors
                   WHERE account_id = '{reader}'::uuid AND channel_id = '{channel}'::uuid),
        'deleted', EXISTS(SELECT 1 FROM messages WHERE id = '{deleted}'::uuid
                          AND channel_id = '{channel}'::uuid AND deleted_at IS NOT NULL))"""
    return json.loads(sql(stack, query))


def require_checkpoint(stack, reader, channel, deleted, expected):
    result = cursor_snapshot(stack, reader, channel, deleted)
    if result != {'cursor': checked_uuid(expected), 'deleted': True}:
        raise RuntimeError('unexpected-database-cursor-after-real-delete')
