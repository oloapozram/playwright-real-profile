# Start Chrome with remote debugging on a CDP port, against your real profile
# (via a directory junction so Chrome allows remote debugging).
#
# Pre-req: all chrome.exe must be closed; otherwise the new process hands off
# to the running instance and the debug port never opens.
#
# Usage:
#   .\start-chrome-with-cdp.ps1
#   .\start-chrome-with-cdp.ps1 -Port 9333 -Profile "Profile 1"

[CmdletBinding()]
param(
    [int]$Port = 9222,
    [string]$Profile = 'Default',
    [string]$ShimPath = (Join-Path $HOME '.playwright-real-profile-link'),
    [string]$UserDataDir = (Join-Path $env:LOCALAPPDATA 'Google\Chrome\User Data')
)

$ErrorActionPreference = 'Stop'

$running = Get-Process chrome -ErrorAction SilentlyContinue
if ($running) {
    Write-Host "Chrome is running. Close it first, then re-run." -ForegroundColor Yellow
    exit 1
}

if (-not (Test-Path $UserDataDir)) {
    Write-Host "Chrome user-data dir not found: $UserDataDir" -ForegroundColor Red
    exit 1
}

# Create or repair the junction shim.
if (Test-Path $ShimPath) {
    $item = Get-Item $ShimPath -Force
    $isLink = $item.Attributes -band [System.IO.FileAttributes]::ReparsePoint
    if (-not $isLink) {
        Write-Host "$ShimPath exists and is not a link. Remove it and re-run." -ForegroundColor Red
        exit 1
    }
} else {
    New-Item -ItemType Junction -Path $ShimPath -Target $UserDataDir | Out-Null
}

$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
if (-not (Test-Path $chrome)) {
    $chrome = 'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'
}
if (-not (Test-Path $chrome)) {
    Write-Host "chrome.exe not found in the standard install locations." -ForegroundColor Red
    exit 1
}

Start-Process $chrome -ArgumentList @(
    "--remote-debugging-port=$Port",
    '--remote-allow-origins=*',
    "--user-data-dir=$ShimPath",
    "--profile-directory=$Profile",
    '--start-maximized'
)

Start-Sleep -Seconds 2
try {
    $probe = Invoke-RestMethod -Uri "http://localhost:$Port/json/version" -TimeoutSec 5
    Write-Host "CDP up on $Port : $($probe.Browser)" -ForegroundColor Green
} catch {
    Write-Host "Chrome launched but the CDP probe on $Port failed: $_" -ForegroundColor Yellow
}
