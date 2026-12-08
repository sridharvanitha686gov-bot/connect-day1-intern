# fix_lan_access.ps1
# Run as Administrator: right-click -> Run with PowerShell (as admin)
# Fixes the PC side so phones on the same Wi-Fi can reach the Connect server on port 8000.

$ErrorActionPreference = "Continue"
$Port = 8000
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$PythonExe = Join-Path $Root "backend\.venv\Scripts\python.exe"

function Is-Admin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $p = New-Object Security.Principal.WindowsPrincipal($id)
    return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

Write-Host "=================================================="
Write-Host " Connect LAN access fix (port $Port)"
Write-Host "=================================================="

if (-not (Is-Admin)) {
    Write-Host ""
    Write-Host "ERROR: Not running as Administrator." -ForegroundColor Red
    Write-Host "Please re-run this script as Administrator." -ForegroundColor Yellow
    Write-Host ""
    Read-Host "Press Enter to exit"
    exit 1
}

# ------------------------------------------------------------------
# 1. Recreate Windows Firewall rules for ALL profiles (Domain/Private/Public)
# ------------------------------------------------------------------
Write-Host ""
Write-Host "[1/4] Configuring Windows Firewall rules..." -ForegroundColor Cyan

foreach ($name in @("Connect LAN TCP 8000", "Connect LAN UDP 8000", "Connect LAN Program")) {
    Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue
}

New-NetFirewallRule -DisplayName "Connect LAN TCP 8000" -Direction Inbound -Action Allow `
    -Protocol TCP -LocalPort $Port -Profile Any -Enabled True | Out-Null
Write-Host "  OK  TCP $Port allowed (Domain, Private, Public)"

New-NetFirewallRule -DisplayName "Connect LAN UDP 8000" -Direction Inbound -Action Allow `
    -Protocol UDP -LocalPort $Port -Profile Any -Enabled True | Out-Null
Write-Host "  OK  UDP $Port allowed (Domain, Private, Public)"

if (Test-Path $PythonExe) {
    New-NetFirewallRule -DisplayName "Connect LAN Program" -Direction Inbound -Action Allow `
        -Program $PythonExe -Profile Any -Enabled True | Out-Null
    Write-Host "  OK  Program allowed: $PythonExe"
}

# ------------------------------------------------------------------
# 2. Mark the Wi-Fi network as Private (Public blocks inbound by default)
# ------------------------------------------------------------------
Write-Host ""
Write-Host "[2/4] Setting network profile to Private..." -ForegroundColor Cyan

$profiles = Get-NetConnectionProfile -ErrorAction SilentlyContinue
foreach ($p in $profiles) {
    if ($p.NetworkCategory -ne "Private") {
        try {
            Set-NetConnectionProfile -InterfaceIndex $p.InterfaceIndex -NetworkCategory Private -ErrorAction Stop
            Write-Host "  OK  '$($p.Name)' ($($p.InterfaceAlias)) -> Private"
        } catch {
            Write-Host "  WARN Could not change '$($p.Name)': $($_.Exception.Message)" -ForegroundColor Yellow
        }
    } else {
        Write-Host "  OK  '$($p.Name)' already Private"
    }
}

# ------------------------------------------------------------------
# 3. Verify the server is listening on all interfaces
# ------------------------------------------------------------------
Write-Host ""
Write-Host "[3/4] Checking server on port $Port..." -ForegroundColor Cyan

$listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($listener) {
    $addrs = ($listener | Select-Object -ExpandProperty LocalAddress -Unique) -join ", "
    Write-Host "  OK  Listening on: $addrs"
    if ($addrs -notmatch "0\.0\.0\.0|::") {
        Write-Host "  WARN Server may only be bound to localhost. Restart it via start_intrasocial.ps1" -ForegroundColor Yellow
    }
} else {
    Write-Host "  ERROR: Nothing is listening on port $Port. Start the server first:" -ForegroundColor Red
    Write-Host "         .\start_intrasocial.ps1"
}

# ------------------------------------------------------------------
# 4. Report the correct LAN URL + Norton warning
# ------------------------------------------------------------------
Write-Host ""
Write-Host "[4/4] LAN URLs to use on phones:" -ForegroundColor Cyan

$urls = @()
foreach ($p in $profiles) {
    $idx = $p.InterfaceIndex
    $addrs = Get-NetIPAddress -InterfaceIndex $idx -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike "169.254.*" -and $_.IPAddress -ne "127.0.0.1" }
    foreach ($a in $addrs) {
        $alias = $p.InterfaceAlias
        $skip = $alias -match "VMware|VirtualBox|Loopback|Npcap|Wintun|VPN|Bluetooth|vEthernet"
        if (-not $skip) {
            $url = "http://$($a.IPAddress):$Port"
            $urls += $url
            Write-Host "  -> $url   ($alias)" -ForegroundColor Green
        }
    }
}

if ($urls.Count -eq 0) {
    Write-Host "  WARN No physical LAN address found. Check Wi-Fi connection." -ForegroundColor Yellow
}

# Norton check
$norton = Get-Service -Name "Norton Firewall" -ErrorAction SilentlyContinue
if ($norton -and $norton.Status -eq "Running") {
    Write-Host ""
    Write-Host "!! Norton 360 Firewall is RUNNING and can silently block these connections." -ForegroundColor Yellow
    Write-Host "   Norton takes over inbound filtering, so Windows rules alone are not enough."
    Write-Host "   Fix in Norton (one time):"
    Write-Host "     1. Open Norton 360 -> Settings -> Firewall"
    Write-Host "     2. Click 'Program Control' -> find python.exe -> set to Allow"
    Write-Host "     3. Click 'Network' / 'Smart Firewall' -> set the current Wi-Fi to 'Private' / 'Trusted'"
}

Write-Host ""
Write-Host "=================================================="
Write-Host " Test from a phone: <URL>/api/health"
Write-Host "=================================================="
Read-Host "Press Enter to close"
