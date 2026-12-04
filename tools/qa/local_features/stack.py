"""Portable loopback-only proxy for Linux Docker and macOS Colima."""
import sys

from tools.qa.critical_client_acceptance.stack import Stack as CriticalStack
from tools.qa.client_lifecycle.stack import Stack as Base
from tools.qa.client_lifecycle.services import read_only_directory_mount

class Stack(CriticalStack):
    def container(self, role, image, *args, **options):
        if role == 'api' and hasattr(self, 'qa_update_catalog'):
            args = (*args, '--mount', f'type=bind,src={self.qa_update_catalog},dst=/qa-client-update/catalog.json,readonly')
        if role != 'proxy':
            return super().container(role, image, *args, **options)
        web_root = str(self.root / 'clients/web/dist')
        if sys.platform == 'win32':
            expected = str(self.root) + ':' + str(self.root) + ':ro'
            if args[:2] != ('-v', expected):
                raise ValueError('Unexpected QA proxy workspace mount')
            args = (*read_only_directory_mount(self.root / 'clients/web/dist', '/qa-web'), *args[2:])
            web_root = '/qa-web'
        config = self.work/'caddy-config'/'Caddyfile'
        config.parent.mkdir(parents=True, exist_ok=True)
        config.write_text('{\n admin off\n auto_https disable_redirects\n}\nhttps://localhost:4810 {\n bind 0.0.0.0\n tls internal\n handle /qa-sfu* {\n  uri strip_prefix /qa-sfu\n  reverse_proxy SFU:4880\n }\n handle /api/* {\n  reverse_proxy API:8080\n }\n handle {\n  root * "ROOT"\n  try_files {path} /index.html\n  file_server\n }\n}\n'.replace('SFU', self.owner+'-sfu').replace('API', self.owner+'-api').replace('ROOT', web_root))
        options['network'] = True
        return Base.container(self, role, image, '--publish','127.0.0.1:4810:4810',*args,**options)
