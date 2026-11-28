"""Source-bound, owned API/TLS fixture; credentials stay in a temporary file."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
from tools.qa.local_features.process import stop_group
from tools.qa.local_features.source_identity import source_identity

SOURCES=(
    'clients/web/src/App.vue','clients/web/src/workspace/WorkspaceApp.vue',
    'clients/web/src/workspace/logout_flow.ts','clients/web/src/identity/auth_client.ts',
    'clients/web/src/identity/current_session.ts','clients/web/src/identity/logout_client.ts',
    'clients/web/src/identity/password_reset_client.ts','clients/web/src/identity/own_sessions/client.ts',
    'backend/internal/app/auth_routes/register.go',
    'backend/internal/identity/logout_user/api/http_handler.go',
    'backend/internal/identity/logout_user/api/account_guard.go',
    'backend/internal/identity/authenticate_session/api/middleware.go',
    'backend/internal/identity/authenticate_session/api/cache_control.go',
)

def sources(root):
    paths=[root/path for path in SOURCES]
    paths+=list((root/'clients/web/src/identity/session_cookie').glob('*.ts'))
    paths+=list((root/'tools/qa/session_isolation').glob('*.mjs'))
    paths+=list((root/'tools/qa/session_isolation').glob('*.py'))
    return {path.relative_to(root).as_posix():hashlib.sha256(path.read_bytes()).hexdigest()
            for path in sorted(set(paths))}

def browser(root,stack,work,destination,viewport):
    file=work/'input.json'
    file.write_text(json.dumps({'password':stack.password,'directory':str(destination),'viewport':viewport}))
    file.chmod(0o600)
    env=dict(os.environ,QA_ORIGIN='https://localhost:4810',QA_INPUT=str(file),QA_DB_OWNER=stack.owner)
    child=subprocess.Popen(['node',str(root/'tools/qa/session_isolation/browser.mjs')],
                           env=env,start_new_session=True)
    try:
        if child.wait(timeout=240)!=0:raise RuntimeError('Session isolation browser failed')
    finally:
        if child.poll() is None:stop_group(child)

def identity(root):
    revision=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()
    return revision,source_identity(root)
