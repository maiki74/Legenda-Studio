# powershell · setup.ps1 · local engine setup · Windows · PowerShell 5.1+
param([switch]$Install, [switch]$DownloadModel, [switch]$InstallTranslation, [switch]$DownloadTranslationModel, [switch]$InstallGpu, [string]$Python)
$ErrorActionPreference = 'Stop'
$taskRoot = $PSScriptRoot
if (-not $Python) {
    $bundledPython = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
    if (Test-Path -LiteralPath $bundledPython) { $Python = $bundledPython }
    elseif (Get-Command python -ErrorAction SilentlyContinue) { $Python = (Get-Command python).Source }
    else { throw 'Python 3.10+ was not found. Pass -Python with the executable path.' }
}
$venvPython = Join-Path $taskRoot '.venv\Scripts\python.exe'
if ($Install -or $InstallTranslation -or $InstallGpu) {
    if (-not (Test-Path -LiteralPath $venvPython)) {
        & $Python -m venv (Join-Path $taskRoot '.venv')
        if ($LASTEXITCODE -ne 0) { throw 'Could not create the local environment.' }
    }
    & $venvPython -m pip install -r (Join-Path $taskRoot 'engine\requirements.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Could not install dependencies.' }
}
if ($InstallGpu) {
    & $venvPython -m pip install -r (Join-Path $taskRoot 'engine\requirements-gpu.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Could not prepare local GPU libraries.' }
}
if ($InstallTranslation) {
    & $venvPython -m pip install 'torch>=2.6,<3' --index-url https://download.pytorch.org/whl/cpu
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the CPU translation engine.' }
    & $venvPython -m pip install -r (Join-Path $taskRoot 'engine\requirements-translation.txt')
    if ($LASTEXITCODE -ne 0) { throw 'Could not install translation dependencies.' }
}
if ($DownloadModel) {
    if (-not (Test-Path -LiteralPath $venvPython)) { throw 'Run with -Install first.' }
    & $venvPython (Join-Path $taskRoot 'engine\download_model.py')
    if ($LASTEXITCODE -ne 0) { throw 'Could not download the model.' }
}
if ($DownloadTranslationModel) {
    if (-not (Test-Path -LiteralPath $venvPython)) { throw 'Run with -InstallTranslation first.' }
    & $venvPython (Join-Path $taskRoot 'engine\download_model.py') --translation
    if ($LASTEXITCODE -ne 0) { throw 'Could not download the translator.' }
}
if (-not $Install -and -not $DownloadModel -and -not $InstallTranslation -and -not $DownloadTranslationModel -and -not $InstallGpu) {
    Write-Host 'This script downloads files only when explicit installation or model flags are supplied.'
    Write-Host 'Setup: .\setup.ps1 -Install -DownloadModel'
    Write-Host 'With translation: .\setup.ps1 -Install -DownloadModel -InstallTranslation -DownloadTranslationModel'
    Write-Host 'Enable NVIDIA GPU: .\setup.ps1 -InstallGpu'
}
