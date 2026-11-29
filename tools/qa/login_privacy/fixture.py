"""Owned, loopback-only API/TLS/database fixture without a media dependency."""
from tools.qa.client_lifecycle.stack import Stack as Base
from tools.qa.client_lifecycle.services import output


class Stack(Base):
    def session_count(self):
        return int(output('docker', 'exec', self.owner+'-db', 'psql', '-U', 'qa', '-d', 'qa',
                          '-Atc', 'SELECT count(*) FROM sessions'))

    def container(self, role, image, *args, **options):
        if role == 'proxy':
            config = self.work/'caddy-config/Caddyfile'
            config.write_text(config.read_text().replace('bind 127.0.0.1', 'bind 0.0.0.0')
                              .replace('reverse_proxy 127.0.0.1:4820',
                                       f'reverse_proxy {self.owner}-api:8080'))
            options['network'] = True
            args = ('--publish', '127.0.0.1:4810:4810', *args)
        return super().container(role, image, *args, **options)
