$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $taskRoot
$taskLocal = Join-Path $taskRoot '.local'
New-Item -ItemType Directory -Force $taskLocal | Out-Null
$taskDocker = 'C:\Program Files\Docker\Docker\resources\bin\docker.exe'
$taskNode = (Get-Command node.exe).Source
$taskEnv = Join-Path $taskRoot '.env'
$taskNpm = (Get-Command npm.cmd).Source
function Get-TaskNewest($paths) {
    $taskItems = foreach ($taskPath in $paths) {
        $taskFull = Join-Path $taskRoot $taskPath
        if (Test-Path $taskFull -PathType Container) { Get-ChildItem -LiteralPath $taskFull -Recurse -File }
        elseif (Test-Path $taskFull) { Get-Item -LiteralPath $taskFull }
    }
    ($taskItems | Measure-Object LastWriteTimeUtc -Maximum).Maximum
}
$taskPackageFiles = @('package.json', 'package-lock.json', 'packages\contracts\package.json', 'apps\api\package.json', 'apps\web\package.json')
$taskInstalled = Join-Path $taskRoot 'node_modules\.package-lock.json'
if (-not (Test-Path $taskInstalled) -or (Get-TaskNewest $taskPackageFiles) -gt (Get-Item $taskInstalled).LastWriteTimeUtc) {
    Write-Host 'Installing packages (npm install)...'
    & $taskNpm install --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }
}
$taskBuildStamp = Join-Path $taskLocal 'build.stamp'
$taskSources = $taskPackageFiles + @(
    'packages\contracts\src', 'packages\contracts\tsconfig.json',
    'apps\api\src', 'apps\api\tsconfig.json', 'apps\api\tsconfig.build.json',
    'apps\web\src', 'apps\web\public', 'apps\web\index.html', 'apps\web\tsconfig.json', 'apps\web\vite.config.ts')
if (-not (Test-Path $taskBuildStamp) -or (Get-TaskNewest $taskSources) -gt (Get-Item $taskBuildStamp).LastWriteTimeUtc) {
    Write-Host 'Code changed, building (npm run build)...'
    & $taskNpm run build
    if ($LASTEXITCODE -ne 0) { throw 'npm run build failed.' }
    Set-Content -LiteralPath $taskBuildStamp -Value (Get-Date -Format o)
    # API đang chạy bản cũ thì tắt để bật lại bằng bản vừa build (web đọc thẳng apps\web\dist, không cần bật lại).
    $taskApiPidPath = Join-Path $taskLocal 'api.pid'
    if (Test-Path $taskApiPidPath) {
        $taskApiId = [int](Get-Content $taskApiPidPath)
        $taskApi = Get-CimInstance Win32_Process -Filter "ProcessId = $taskApiId" -ErrorAction SilentlyContinue
        if ($taskApi -and $taskApi.CommandLine.Contains((Join-Path $taskRoot 'apps\api\dist\main.js'))) { Stop-Process -Id $taskApiId; Start-Sleep -Seconds 1 }
        Remove-Item -LiteralPath $taskApiPidPath
    }
}
& $taskDocker compose up -d --wait --wait-timeout 120 db
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL did not start. Open Docker Desktop and wait for Engine running.' }
function Start-TaskNode($name, $entry, $workingDir, $port) {
    $taskPidPath = Join-Path $taskLocal ($name + '.pid')
    if (Test-Path $taskPidPath) {
        $taskExistingId = [int](Get-Content $taskPidPath)
        $taskExisting = Get-CimInstance Win32_Process -Filter "ProcessId = $taskExistingId" -ErrorAction SilentlyContinue
        if ($taskExisting -and $taskExisting.CommandLine.Contains($entry)) { return }
    }
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) { throw "Port $port is occupied." }
    $taskProcess = Start-Process -FilePath $taskNode -ArgumentList @('--env-file="' + $taskEnv + '"', '"' + $entry + '"') -WorkingDirectory $workingDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $taskLocal ($name + '.log')) -RedirectStandardError (Join-Path $taskLocal ($name + '.error.log')) -PassThru
    Set-Content -LiteralPath $taskPidPath -Value $taskProcess.Id
}
Start-TaskNode 'api' (Join-Path $taskRoot 'apps\api\dist\main.js') (Join-Path $taskRoot 'apps\api') 4100
Start-TaskNode 'web' (Join-Path $taskRoot 'scripts\windows-web.mjs') $taskRoot 8088
for ($taskAttempt = 0; $taskAttempt -lt 30; $taskAttempt++) {
    try {
        $taskHealth = Invoke-RestMethod 'http://127.0.0.1:8088/api/v1/system/health' -TimeoutSec 2
        Write-Host 'Ready: http://localhost:8088'
        exit 0
    } catch { Start-Sleep -Seconds 1 }
}
throw 'Application did not become ready. See .local logs.'
