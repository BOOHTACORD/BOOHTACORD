"""Owned post-fault signal recovery, retaining the existing four/25-second bound."""
import time
from tools.qa.ws_session.measure import require
from tools.qa.ws_session.peer_failure import PeerOperationFailure


def recover_peer(peer,credential):
    started=time.monotonic();attempts=0;last=None
    while attempts<4 and time.monotonic()-started<25:
        # An API denial is not a transient SFU handshake and must propagate.
        values=credential()
        require(time.monotonic()-started<25)
        attempts+=1
        try:
            result=peer.ask('connect',**values)
        except PeerOperationFailure as error:
            if not error.transient:raise
            last=error
        else:
            require(result.get('connected') is True)
            elapsed=time.monotonic()-started
            require(elapsed<25)
            return attempts,round(elapsed,3)
        if attempts==4 or 25-(time.monotonic()-started)<=1:break
        time.sleep(1)
    if last is not None:raise last
    raise AssertionError('Media rejoin recovery budget exhausted')
