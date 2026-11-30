"""Native ICE may use a local private interface across the Windows/WSL boundary."""
from ipaddress import ip_address
import socket
from tools.qa.realtime_recovery.native.stack import Stack as Base


class Stack(Base):
    def __init__(self, *args, ice_address='127.0.0.1'):
        super().__init__(*args)
        address = ip_address(ice_address)
        if address.version != 4 or not address.is_private or address.is_unspecified or address.is_link_local:
            raise ValueError('Only loopback or a local private IPv4 ICE interface is permitted')
        self.ice_address = str(address)

    def start(self):
        if self.ice_address != '127.0.0.1':
            for kind, port in [(socket.SOCK_STREAM, 4981), (socket.SOCK_DGRAM, 4982)]:
                with socket.socket(socket.AF_INET, kind) as listener:
                    listener.bind((self.ice_address, port))
        super().start()

    def container(self, role, image, *args, **options):
        if role == 'sfu' and self.ice_address != '127.0.0.1':
            tcp, udp = '127.0.0.1:4981:4981/tcp', '127.0.0.1:4982:4982/udp'
            command = options.get('command', ())
            if tcp not in args or udp not in args or command[-2:] != ('--node-ip', '127.0.0.1'):
                raise ValueError('Unexpected owned SFU fixture configuration')
            args = tuple(value.replace(tcp, self.ice_address+':4981:4981/tcp')
                .replace(udp, self.ice_address+':4982:4982/udp') for value in args)
            options['command'] = (*command[:-1], self.ice_address)
        super().container(role, image, *args, **options)
