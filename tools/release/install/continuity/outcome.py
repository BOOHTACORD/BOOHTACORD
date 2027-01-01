"""Bounded continuity evidence shared by installer and delivery receipts."""
STAGES = {'before_switch', 'during_switch', 'after_switch'}
VOICE_PHASES = {'voice_' + stage + '_' + reason for stage in STAGES
                for reason in ('missing', 'unavailable', 'client_disconnect')}


class VoiceFailure(ValueError):
    def __init__(self, stage, reason, affected):
        self.phase = 'voice_' + stage + '_' + reason
        self.affected = affected
        super().__init__('Voice continuity: ' + self.phase)


def valid_count(phase, count):
    return phase in VOICE_PHASES and type(count) is int and 0 <= count <= 10000 and (
        count > 0 or phase.endswith('_unavailable'))


def validate_exits(voice):
    exits = voice.get('confirmed_exits')
    if (not isinstance(exits, dict) or not exits or not set(exits) <= STAGES
            or not all(type(count) is int and count > 0 for count in exits.values())
            or sum(exits.values()) > voice['participants']):
        raise ValueError('Invalid confirmed voice exits')
