"""Finite owned-peer failure metadata; an unknown failure never grants a retry."""


class PeerOperationFailure(AssertionError):
    def __init__(self,value):
        self.kind=value.get('kind') if value.get('kind') in {
            'ConnectionError','TypeError','ReferenceError','TimeoutError','Error'} else 'OtherError'
        self.phase=value.get('phase') if value.get('phase') in {
            'old-disconnect','signal-connect','publish-data','disconnect'} else 'unknown'
        reason=value.get('reason');status=value.get('http_status')
        self.reason=reason if type(reason) is int and 0<=reason<=7 else None
        self.http_status=status if type(status) is int and 100<=status<=599 else None
        super().__init__('Owned peer operation failed')

    @property
    def transient(self):
        # WebSocket=6 in the pinned LiveKit Client; require the failed handshake,
        # not the separately successful /rtc/validate response or a message match.
        return (self.kind=='ConnectionError' and self.phase=='signal-connect'
                and self.reason==6 and self.http_status in {500,502,503,504})
