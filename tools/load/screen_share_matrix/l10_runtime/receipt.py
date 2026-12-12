"""Validate a completed local L10 browser receipt and its mixed workload."""

def validate_activity(activity):
    if not isinstance(activity, dict) or set(activity) != {'steady', 'soak'}:
        return False
    return all(
        isinstance(window, dict) and set(window) == {'rounds', 'textMessages', 'dmMessages'}
        and all(type(value) is int for value in window.values())
        and window['rounds'] >= 2
        and window['textMessages'] == window['dmMessages'] == window['rounds']
        for window in activity.values()
    )


def validate_result(result, executed, schedule, elapsed):
    if elapsed < sum(executed.values()) or not isinstance(result, dict):
        return False
    if result.get('outcome') != 'PASS' or result.get('graphVerified') is not True or result.get('rosterEmpty') is not True:
        return False
    completed, reported = result.get('phasesCompleted'), result.get('faults')
    return (
        isinstance(completed, dict) and set(completed) == set(executed)
        and all(type(completed[key]) is int and completed[key] >= executed[key] for key in executed)
        and isinstance(reported, list) and len(reported) == len(schedule.faults)
        and all(isinstance(event, dict) and event.get('kind') == fault.kind and type(event.get('events')) is int
                and 1 <= event['events'] <= fault.max_events for event, fault in zip(reported, schedule.faults, strict=True))
        and validate_activity(result.get('activity'))
    )
