"""Fail closed on a missing/false security outcome; never retain payloads."""
CASES=(
    'secure_cookie','origin_guard_preserved','private_responses_not_cacheable','logout_http_denied','logout_ws_denied','logout_socket_closed',
    'logout_siblings_preserved','guarded_logout_idempotent','stale_account_logout_denied',
    'late_protected_reply_preserves_account','remote_revoke_http_denied','remote_revoke_ws_denied',
    'remote_revoke_socket_closed','remote_revoke_siblings_preserved','revoked_socket_no_late_event',
    'foreign_revoke_denied','stale_account_revoke_denied','restore_login_serialized',
    'cross_tab_account_refresh','old_profile_reply_cannot_enter_new_account',
    'inpage_account_switch_clears_private_ui','delayed_guarded_logout_preserves_new_login',
    'private_media_cache_policy_preserved',
)

def validate_browser(value):
    if (type(value) is not dict or set(value)!={'status','width','cases'}
            or value['status']!='PASS' or value['width'] not in (393,1440)
            or type(value['cases']) is not dict or set(value['cases'])!=set(CASES)
            or any(item is not True for item in value['cases'].values())):
        raise ValueError('Incomplete session isolation evidence')
    return value
