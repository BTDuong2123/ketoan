# Khôi phục bản sao lưu từ máy chủ vào một database mới trên máy này và trỏ .env sang đó.
#
#   powershell -ExecutionPolicy Bypass -File scripts\khoi-phuc-windows.ps1 -File "C:\duong-dan\ketoan-YYYYMMDD-HHMMSS.sql.gz"
#   ... -Database ketoan_that     tên database đích (mặc định ketoan_that; đã có thì xoá và tạo lại)
#
# Nhận tệp .sql.gz / .sql do scripts/sao-luu.sh tạo, hoặc tệp .dump (pg_dump -Fc).
# .env cũ được chép sang .local\env-before-<database>.env; database đang dùng trước đó giữ nguyên.
param(
    [Parameter(Mandatory = $true)][string]$File,
    [string]$Database = 'ketoan_that'
)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path $PSScriptRoot -Parent
Set-Location -LiteralPath $taskRoot
$taskDocker = 'C:\Program Files\Docker\Docker\resources\bin\docker.exe'
$taskEnv = Join-Path $taskRoot '.env'

if (-not (Test-Path -LiteralPath $File)) { throw "Không thấy tệp sao lưu: $File" }
if ($Database -notmatch '^[a-z_][a-z0-9_]*$') { throw "Tên database không hợp lệ: $Database" }

function Invoke-Docker {
    & $taskDocker @args
    if ($LASTEXITCODE -ne 0) { throw "Lệnh docker lỗi: $args" }
}

Write-Host '== 1. Dừng ứng dụng, bật PostgreSQL'
& (Join-Path $PSScriptRoot 'stop-windows.ps1')
Invoke-Docker compose up -d --wait --wait-timeout 120 db

Write-Host "== 2. Tạo database $Database"
Invoke-Docker compose exec -T db psql -U ketoan -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS $Database WITH (FORCE)" -c "CREATE DATABASE $Database OWNER ketoan"

Write-Host '== 3. Nạp bản sao lưu'
$taskName = [IO.Path]::GetFileName($File)
Invoke-Docker compose cp $File "db:/tmp/$taskName"
if ($taskName -like '*.dump') {
    Invoke-Docker compose exec -T db pg_restore -U ketoan -d $Database --no-owner --exit-on-error "/tmp/$taskName"
} elseif ($taskName -like '*.gz') {
    Invoke-Docker compose exec -T db sh -c "gunzip -c '/tmp/$taskName' | psql -q -v ON_ERROR_STOP=1 -U ketoan -d $Database"
} else {
    Invoke-Docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U ketoan -d $Database -f "/tmp/$taskName"
}
Invoke-Docker compose exec -T db rm -f "/tmp/$taskName"

Write-Host '== 4. Trỏ .env sang database mới'
Copy-Item -LiteralPath $taskEnv -Destination (Join-Path $taskRoot ".local\env-before-$Database.env") -Force
$taskContent = [IO.File]::ReadAllText($taskEnv)
$taskContent = [regex]::Replace($taskContent, '(DATABASE_URL="?postgres://[^/\s"]+/)[A-Za-z0-9_]+', "`${1}$Database")
[IO.File]::WriteAllText($taskEnv, $taskContent, (New-Object Text.UTF8Encoding $false))

Write-Host '== 5. Bật lại ứng dụng (API tự chạy migration mới)'
& (Join-Path $PSScriptRoot 'start-windows.ps1')
