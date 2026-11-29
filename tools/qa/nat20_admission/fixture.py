"""Only this controller's private synthetic stack may trust its logical edge."""
import json
from tools.qa.auth_faults.fixture import Stack as Base
from tools.qa.client_lifecycle.services import output


class Stack(Base):
    def start(self):
        super().start()
        network = json.loads(output('docker', 'network', 'inspect', self.owner))[0]
        assert network['Labels']['boohtacord.qa.owner'] == self.owner
        self.gateway = network['IPAM']['Config'][0]['Gateway']
        proxy = json.loads(output('docker', 'container', 'inspect', self.owned('proxy')))[0]
        self.proxy = proxy['NetworkSettings']['Networks'][self.owner]['IPAddress']
        self.trust(True)
        self.sql("UPDATE users SET password_hash=(SELECT password_hash FROM users WHERE login='qa_admin') "
                 "WHERE login LIKE 'qa_member_%'")

    def trust(self, direct):
        self.environment['TRUSTED_PROXY_CIDRS'] = self.proxy+'/32'+(','+self.gateway+'/32' if direct else '')
        self.restart()

    @property
    def accounts(self):
        return ['qa_admin']+[f'qa_member_{index:02}' for index in range(1, 20)]
