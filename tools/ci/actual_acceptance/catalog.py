"""Fixed real controllers and required public reports; no configurable command input."""
import sys

PY=sys.executable
OPERATIONS={
    'uploads-access':[[PY,'-m','unittest','tools.qa.uploads_access.test_client','tools.qa.uploads_access.test_receipt','tools.ci.actual_acceptance.uploads_profile.test_profile','tools.ci.actual_acceptance.uploads_profile.test_history','tools.ci.actual_acceptance.ws_profile.test_history'],
                      [PY,'-m','tools.qa.uploads_access.run']],
    'ws-session':[[PY,'-m','unittest','tools.qa.ws_session.test_receipt','tools.ci.actual_acceptance.ws_profile.test_profile','tools.ci.actual_acceptance.ws_profile.test_history','tools.qa.dependency_outage.test_receipt','tools.qa.dependency_outage.test_privacy','tools.qa.dependency_outage.test_publication'],
                  [PY,'-m','tools.qa.ws_session.native'],[PY,'-m','tools.qa.ws_session.run'],[PY,'-m','tools.qa.dependency_outage.run']],
    'lifecycle':[
        [PY,'-m','unittest','tools.ci.actual_acceptance.test_failure_location','tools.ci.actual_acceptance.test_roster_stage','tools.qa.client_lifecycle.test_services','tools.qa.client_lifecycle.test_telemetry','tools.qa.critical_client_acceptance.test_stack','tools.qa.refresh_baseline.test_archive','tools.qa.upload_reservations.test_measure','tools.qa.upload_reservations.test_scenario','tools.qa.upload_reservations.test_client'],
        ['node','--test','tools/qa/critical_client_acceptance/requests.test.mjs',
         'tools/qa/history_edit_retention/test_seed.mjs',
         'tools/qa/critical_client_acceptance/roster_websocket_observer.test.mjs',
         'tools/qa/critical_client_acceptance/roster_diagnostics.test.mjs',
         'tools/qa/critical_client_acceptance/sfu_control.test.mjs',
         'tools/qa/critical_client_acceptance/roster_websocket_network.test.mjs',
         'tools/qa/critical_client_acceptance/select_stream.test.mjs',
         'tools/qa/critical_client_acceptance/screen_preview_outage.test.mjs',
         'tools/qa/client_lifecycle/login_diagnostics.test.mjs',
         'tools/qa/client_lifecycle/click_diagnostic.test.mjs',
         'tools/qa/client_lifecycle/voice_workspace_search.test.mjs',
         'tools/qa/macos_sender/test_stage_receiver_policy.mjs',
         'clients/web/artifacts/design-v2/reference-live-state.test.mjs'],
        [PY,'-m','tools.qa.refresh_baseline.run','--revision','BASELINE'],
        [PY,'-m','tools.qa.client_lifecycle.run','--critical','--width','1440','--output-root','.out/client-lifecycle'],
        [PY,'-m','tools.qa.client_lifecycle.run','--critical','--width','1024','--output-root','.out/client-lifecycle'],
        [PY,'-m','tools.qa.upload_reservations.run'],
        [PY,'-m','tools.qa.session_isolation.run','--width','1440'],
        [PY,'-m','tools.qa.session_isolation.run','--width','393'],
        [PY,'-m','unittest','tools.qa.login_privacy.test_receipt'],
        [PY,'-m','tools.qa.login_privacy.run'],
        [PY,'-m','unittest','tools.qa.auth_faults.test_receipt'],
        [PY,'-m','tools.qa.auth_faults.run'],
        [PY,'-m','unittest','tools.qa.nat20_admission.test_receipt'],
        [PY,'-m','tools.qa.nat20_admission.run']],
    'next':[
        [PY,'-m','unittest','tools.qa.next_client_acceptance.test_window_manager'],
        ['node','--test','tools/qa/next_client_acceptance/input_files.test.mjs','tools/qa/next_client_acceptance/failure.test.mjs','tools/qa/next_client_acceptance/navigation_fixture.test.mjs','tools/qa/next_client_acceptance/fresh_browser.test.mjs','tools/qa/next_client_acceptance/mutation_session.test.mjs','tools/qa/next_client_acceptance/revocation_sql.test.mjs'],
        ['xvfb-run','--auto-servernum','bash','-c','set -euo pipefail; openbox --sm-disable >/dev/null 2>&1 & wm=$!; trap \'kill "$wm" 2>/dev/null || true; wait "$wm" 2>/dev/null || true\' EXIT; python3 -m tools.qa.next_client_acceptance.window_manager; node tools/qa/next_client_acceptance/visibility_smoke.mjs'],
        ['xvfb-run','--auto-servernum','bash','-c','openbox --sm-disable >/dev/null 2>&1 & wm=$!; trap "kill $wm" EXIT; '+PY+' -m tools.qa.next_client_acceptance.run']],
    'sfu':[[PY,'-m','unittest','tools.qa.sfu_snapshot_measure.test_identity'],
           [PY,'-m','tools.qa.sfu_snapshot_measure.run','--expect-reduction']],
}
REPORTS={
    'uploads-access':['.out/uploads-access/report.json'],
    'ws-session':['.out/ws-session/report.json','.out/dependency-outage/report.json'],
    'lifecycle':['.out/refresh-baseline/report.json','.out/client-lifecycle/1440/report.json',
                 '.out/client-lifecycle/1024/report.json','.out/upload-reservations/report.json',
                 '.out/session-isolation/1440/report.json','.out/session-isolation/393/report.json',
                 '.out/login-privacy/report.json','.out/auth-faults/report.json','.out/nat20-admission/report.json'],
    'next':['.out/next-client-acceptance/report.json','.out/next-client-acceptance/limited.json','.out/next-client-acceptance/unlimited.json'],
    'sfu':['.out/sfu-snapshot-measure/report.json'],
}
ROOTS={'uploads-access':['.out/uploads-access'],'ws-session':['.out/ws-session','.out/dependency-outage'],'lifecycle':['.out/refresh-baseline','.out/client-lifecycle','.out/upload-reservations','.out/session-isolation','.out/login-privacy','.out/auth-faults','.out/nat20-admission'],
       'next':['.out/next-client-acceptance'],'sfu':['.out/sfu-snapshot-measure']}
LIMITS={'uploads-access':1800,'lifecycle':1500,'next':1200,'sfu':900,'ws-session':900}
