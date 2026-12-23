# powershell · start-engine.ps1 · local companion · Windows · PowerShell 5.1+
param([string]$Python)
$ErrorActionPreference = 'Stop'
if (-not $Python) { $Python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe' }
if (-not (Test-Path -LiteralPath $Python)) { throw 'Engine is not prepared. Run setup.ps1 -Install -DownloadModel.' }
& $Python (Join-Path $PSScriptRoot 'engine\server.py')
if ($LASTEXITCODE -ne 0) { throw 'The engine stopped with an error.' }
