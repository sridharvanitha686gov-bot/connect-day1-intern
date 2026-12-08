$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$PythonExe = Join-Path $Root "backend\.venv\Scripts\python.exe"

if (-not (Test-Path $PythonExe)) {
    Write-Host "Virtual environment not found. Creating backend\.venv and installing dependencies..."
    python -m venv (Join-Path $Root "backend\.venv")
    & $PythonExe -m pip install -r (Join-Path $Root "backend\requirements.txt")
}

Set-Location (Join-Path $Root "backend")
& $PythonExe run.py
