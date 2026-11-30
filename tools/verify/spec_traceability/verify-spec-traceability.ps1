$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '../../..')
try {
    python -m tools.verify.spec_traceability.run
    if ($LASTEXITCODE -ne 0) { throw 'Repository requirements verification failed.' }
} finally {
    Pop-Location
}
