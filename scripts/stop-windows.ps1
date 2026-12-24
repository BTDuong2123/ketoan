$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path $PSScriptRoot -Parent
$taskLocal = Join-Path $taskRoot '.local'
foreach ($taskName in @('web','api')) {
    $taskPidPath = Join-Path $taskLocal ($taskName + '.pid')
    if (Test-Path $taskPidPath) {
        $taskProcessId = [int](Get-Content $taskPidPath)
        $taskProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $taskProcessId" -ErrorAction SilentlyContinue
        $taskEntry = if ($taskName -eq 'api') { Join-Path $taskRoot 'apps\api\dist\main.js' } else { Join-Path $taskRoot 'scripts\windows-web.mjs' }
        if ($taskProcess -and $taskProcess.CommandLine.Contains($taskEntry)) { Stop-Process -Id $taskProcessId }
        Remove-Item -LiteralPath $taskPidPath
    }
}
$taskDocker = 'C:\Program Files\Docker\Docker\resources\bin\docker.exe'
Push-Location -LiteralPath $taskRoot
try {
    & $taskDocker compose stop db
    if ($LASTEXITCODE -ne 0) { throw 'Could not stop Docker PostgreSQL.' }
} finally { Pop-Location }
Write-Host 'Stopped. Database files are preserved.'
