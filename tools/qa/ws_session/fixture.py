"""Owned production API/Caddy plus a standalone real SFU; no Redis/egress."""
import base64
import hashlib
import secrets
import subprocess
from tools.audio.livekit_fixture import IMAGE
from tools.qa.auth_faults.fixture import Stack as Base
from tools.qa.client_lifecycle.services import ports_available, read_only_directory_mount
from tools.qa.client_lifecycle.stack import ready


class Stack(Base):
    def start(self):
        ports_available((4880, 4881))
        self.environment['LIVEKIT_PUBLIC_WS_URL'] = 'ws://127.0.0.1:4880'
        self.environment['LIVEKIT_PRIVATE_HTTP_URL'] = f'http://{self.owner}-sfu:4880'
        config = self.work/'sfu-config'
        config.mkdir()
        (config/'livekit.yaml').write_text(f'''port: 4880
bind_addresses: ["0.0.0.0"]
rtc:
  tcp_port: 4881
  udp_port: 4882
  use_external_ip: false
keys:
  qa-only: qa-local-only-secret-12345
webhook:
  api_key: qa-only
  urls: ["http://{self.owner}-api:8080/internal/livekit/roster"]
''')
        super().start()
        self.container('sfu', IMAGE, '--publish', '127.0.0.1:4880:4880/tcp',
                       '--publish', '127.0.0.1:4881:4881/tcp', '--publish', '127.0.0.1:4882:4882/udp',
                       *read_only_directory_mount(config, '/qa-config'),
                       command=('--config', '/qa-config/livekit.yaml'))
        ready('http://127.0.0.1:4880')
        self.cookies = []
        self.sql("INSERT INTO users(id,login,display_name,password_hash,role) "
                 "SELECT gen_random_uuid(),'qa_ws_'||i,'Synthetic WS',"
                 "(SELECT password_hash FROM users WHERE login='qa_admin'),'MEMBER' FROM generate_series(1,140)i")
        statements = []
        for index in range(1, 141):
            cookies = []
            for _ in range(4):
                raw = secrets.token_bytes(32)
                token = base64.urlsafe_b64encode(raw).rstrip(b'=').decode()
                digest = hashlib.sha256(raw).hexdigest()
                statements.append("INSERT INTO sessions(token_digest,user_id,expires_at) SELECT decode('"+digest+
                                  "','hex'),id,now()+interval '1 hour' FROM users WHERE login='qa_ws_"+str(index)+"'")
                cookies.append('vp_session='+token)
            self.cookies.append(cookies)
        self.sql(';'.join(statements))

    def sfu(self, available):
        name = self.owned('sfu')
        subprocess.run(['docker', 'unpause' if available else 'pause', name],
                       check=True, stdout=subprocess.DEVNULL)
        if available:
            ready('http://127.0.0.1:4880')
