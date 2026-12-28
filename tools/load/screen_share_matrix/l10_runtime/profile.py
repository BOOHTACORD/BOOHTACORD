"""L10 schedule payload shared by the diagnostic and full run."""


def schedule_payload(schedule, phases, fault_offsets):
    return {'profileId': schedule.profile_id, 'rooms': schedule.room_count,
            'participants': schedule.participants, 'publishers': schedule.publishers,
            'repeats': schedule.repeats, 'phasesSeconds': phases,
            'faultActors': {'reconnectTarget': schedule.actors.reconnect_target,
                            'reconnectPublisher': schedule.actors.reconnect_publisher,
                            'controlActor': schedule.actors.control_actor},
            'faults': [{'kind': fault.kind, 'atSeconds': fault_offsets[fault.kind],
                        'maxEvents': fault.max_events} for fault in schedule.faults],
            'subscriptions': [list(edge) for edge in schedule.subscriptions]}
