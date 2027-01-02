"""Faults operate only on this controller's disposable, ownership-labelled stack."""
import contextlib
import subprocess
import time
from tools.qa.login_privacy.fixture import Stack as Base
from tools.qa.client_lifecycle.services import LABEL, output
from tools.qa.client_lifecycle.stack import Stack as NativeContainers


class Stack(Base):
    capacity_start = True

    def start_api(self):
        if not self.capacity_start:
            return super().start_api()
        # 16 total less 3 reserved leaves room for all 12 account lookups.
        # Only the initial API runs the burst. Later database faults use defaults.
        original = self.environment['DATABASE_URL']
        try:
            self.environment['DATABASE_URL'] = original+'&pool_max_conns=16'
            super().start_api()
            self.capacity_start = False
        finally:
            self.environment['DATABASE_URL'] = original

    def container(self, role, image, *args, **options):
        if role == 'api':
            args = ('--network-alias', 'api', *args)
        if role == 'proxy':
            config = self.work/'caddy-config/Caddyfile'
            native = (self.root/'deploy/caddy/Caddyfile').read_text()
            config.write_text('{\n admin off\n auto_https disable_redirects\n local_certs\n}\n'+native)
            options['network'] = True
            args = ('--publish', '127.0.0.1:4810:4810', '-e', 'PUBLIC_HOST=localhost:4810', *args)
        return NativeContainers.container(self, role, image, *args, **options)

    def owned(self, role):
        name = self.owner+'-'+role
        assert output('docker', 'container', 'inspect', name,
                      '--format', '{{index .Config.Labels "'+LABEL+'"}}') == self.owner
        return name

    def sql(self, statement):
        return output('docker', 'exec', self.owned('db'), 'psql', '-Atq', '-U', 'qa', '-d', 'qa',
                      '-v', 'ON_ERROR_STOP=1', '-c', statement)

    def waiting(self, table):
        patterns = {'users': '%password_hash, blocked_at IS NOT NULL%',
                    'sessions': '%INSERT INTO sessions (token_digest, user_id, expires_at)%'}
        return int(self.sql("SELECT count(*) FROM pg_stat_activity WHERE datname='qa' "
                            "AND wait_event_type='Lock' AND query LIKE '"+patterns[table]+"'"))

    @contextlib.contextmanager
    def lock(self, table):
        assert table in ('users', 'sessions', 'maintenance_admission')
        name = self.owned('db')
        statement = ("SET application_name='qa-auth-lock'; BEGIN; LOCK TABLE "+table+
                     " IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(40); ROLLBACK;")
        process = subprocess.Popen(['docker', 'exec', name, 'psql', '-U', 'qa', '-d', 'qa',
                                    '-v', 'ON_ERROR_STOP=1', '-c', statement],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(50):
                if self.sql("SELECT count(*) FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid "
                            "WHERE a.application_name='qa-auth-lock' AND l.mode='AccessExclusiveLock' AND l.granted") == '1':
                    break
                time.sleep(.1)
            else:
                raise RuntimeError('Owned lock did not start')
            yield
        finally:
            self.sql("SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                     "WHERE application_name='qa-auth-lock' AND datname='qa'")
            process.wait(timeout=10)

    @contextlib.contextmanager
    def paused(self):
        name = self.owned('db')
        subprocess.run(['docker', 'pause', name], check=True, stdout=subprocess.DEVNULL)
        try:
            yield
        finally:
            subprocess.run(['docker', 'unpause', name], check=True, stdout=subprocess.DEVNULL)

    @contextlib.contextmanager
    def slow_cpu(self):
        name = self.owned('api')
        subprocess.run(['docker', 'update', '--cpus', '.25', name], check=True, stdout=subprocess.DEVNULL)
        try:
            yield
        finally:
            subprocess.run(['docker', 'update', '--cpus', '2', name], check=True, stdout=subprocess.DEVNULL)
