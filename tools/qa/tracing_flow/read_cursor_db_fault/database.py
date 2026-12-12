"""Install one selected cursor-write fault in the owned disposable database."""
from contextlib import contextmanager
from subprocess import CalledProcessError

from ..kick_readback import sql
from ..read_cursor_race.database import checked_uuid, cursor_snapshot
from ..tempo_outage.tempo_control import owned_container, state


def require_healthy_candidate(stack, witness, expected):
    reader, channel, target = map(checked_uuid, (witness['reader'], witness['channel'], witness['target']))
    if cursor_snapshot(stack, reader, channel, target) != {'cursor': checked_uuid(expected), 'deleted': False}:
        raise RuntimeError('unexpected-db-fault-checkpoint')
    exists = sql(stack, f"""SELECT EXISTS(
        SELECT 1 FROM messages WHERE id = '{target}'::uuid
        AND channel_id = '{channel}'::uuid AND deleted_at IS NULL)""")
    if exists != 't':
        raise RuntimeError('fault-target-not-visible-in-owned-database')


def _modify(stack, statement):
    if state(owned_container(stack, 'db')) != 'true/false':
        raise RuntimeError('fault-fixture-database-not-running')
    try:
        sql(stack, "SET lock_timeout = '2s'; SET statement_timeout = '5s'; " + statement)
    except CalledProcessError:
        raise RuntimeError('owned-database-fault-mutation-failed') from None


@contextmanager
def denied_write(stack, witness):
    reader, channel, target = map(checked_uuid, (witness['reader'], witness['channel'], witness['target']))
    name = 'qa_read_cursor_' + target.replace('-', '')[:16]
    create = f"""
        BEGIN;
        CREATE FUNCTION public.{name}() RETURNS trigger LANGUAGE plpgsql
        SET search_path = pg_catalog AS $fixture$
        BEGIN
            IF NEW.account_id = '{reader}'::uuid AND NEW.channel_id = '{channel}'::uuid
               AND NEW.message_id = '{target}'::uuid THEN
                RAISE EXCEPTION 'owned read cursor write fault' USING ERRCODE = 'XX000';
            END IF;
            RETURN NEW;
        END;
        $fixture$;
        CREATE TRIGGER {name} BEFORE INSERT OR UPDATE ON public.channel_read_cursors
        FOR EACH ROW EXECUTE FUNCTION public.{name}();
        COMMIT;
    """
    _modify(stack, create)
    try:
        yield
    finally:
        _modify(stack, f"""BEGIN;
            DROP TRIGGER {name} ON public.channel_read_cursors;
            DROP FUNCTION public.{name}();
            COMMIT;""")
