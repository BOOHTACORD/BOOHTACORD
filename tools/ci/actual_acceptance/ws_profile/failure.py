"""Publish only validated finite dependency-outage failure metadata."""
import json
import subprocess
from tools.ci.artifact_policy.capture_data import safe_json,strict_json
from tools.qa.dependency_outage.failure import diagnostic


def collect(root,destination):
    path=root/'.out/dependency-outage/report.json'
    if not path.exists(): return []
    if (not path.is_file() or path.is_symlink() or path.stat().st_size>2_000_000
            or not path.resolve().is_relative_to(root.resolve())):
        raise ValueError('Dependency diagnostic path is invalid')
    source=subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip()
    result=diagnostic(strict_json(path.read_bytes()),source)
    safe_json(result)
    (destination/'dependency-failure.json').write_text(json.dumps(result,sort_keys=True)+'\n',encoding='utf-8')
    return ['dependency-failure.json']
