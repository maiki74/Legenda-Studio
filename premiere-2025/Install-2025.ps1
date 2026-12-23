#Requires -Version 5.1
param([string]$StageOnly)
$ErrorActionPreference = 'Stop'
$panelSource = Join-Path $PSScriptRoot 'panel'
$companionSource = Join-Path $PSScriptRoot 'companion'
$dataRoot = Join-Path $env:LOCALAPPDATA 'Legenda Studio'
$engineRoot = Join-Path $dataRoot 'Engine-0.4.0-EN'
$extensionRoot = Join-Path $env:APPDATA 'Adobe\CEP\extensions'
$extensionName = 'com.maiki.legenda-studio.cep.en.window'

function Copy-DirectoryContents([string]$Source, [string]$Destination) {
    New-Item -ItemType Directory -Path $Destination -Force | Out-Null
    foreach ($item in Get-ChildItem -LiteralPath $Source -Force) {
        Copy-Item -LiteralPath $item.FullName -Destination $Destination -Recurse
    }
}
function Test-Panel([string]$Folder) {
    foreach ($name in @('CSXS\manifest.xml','index.html','adapter.js','bootstrap.jsx','host.jsx','main.js','motor-local.zip')) {
        if (-not (Test-Path -LiteralPath (Join-Path $Folder $name) -PathType Leaf)) { throw "Panel file missing: $name" }
    }
    [xml]$manifest = Get-Content -LiteralPath (Join-Path $Folder 'CSXS\manifest.xml') -Raw
    if ($manifest.ExtensionManifest.ExtensionBundleId -ne $extensionName) { throw 'Unexpected panel ID.' }
}
function Assert-Under([string]$Path, [string]$Root) {
    $full = [IO.Path]::GetFullPath($Path)
    $prefix = [IO.Path]::GetFullPath($Root).TrimEnd('\') + '\'
    if (-not $full.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { throw "Invalid path: $full" }
}
if ($StageOnly) {
    if (Test-Path -LiteralPath $StageOnly) { throw 'StageOnly destination must not exist.' }
    Copy-DirectoryContents $panelSource $StageOnly
    Test-Panel $StageOnly
    Write-Host "Panel staged at $StageOnly"
    exit 0
}
if (-not [Environment]::Is64BitOperatingSystem) { throw '64-bit Windows is required.' }
if (Get-Process -Name 'Adobe Premiere Pro' -ErrorAction SilentlyContinue) {
    throw 'Save your projects and close Premiere before installing.'
}
if (-not (Test-Path -LiteralPath (Join-Path $companionSource 'engine\server.py'))) { throw 'Companion source is missing.' }
Test-Panel $panelSource

$tempRoot = Join-Path $dataRoot 'InstallTemp'
$stage = Join-Path $tempRoot ([Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage -Force | Out-Null
function Find-Python {
    $candidates = @()
    $localPython = Join-Path $dataRoot 'Python312\python.exe'
    if (Test-Path -LiteralPath $localPython) { $candidates += @{Exe=$localPython; Args=@()} }
    $launcher = Get-Command py.exe -ErrorAction SilentlyContinue
    if ($launcher) { $candidates += @{Exe=$launcher.Source; Args=@('-3.12')} }
    $command = Get-Command python.exe -ErrorAction SilentlyContinue
    if ($command -and $command.Source -notmatch '\\WindowsApps\\') { $candidates += @{Exe=$command.Source; Args=@()} }
    foreach ($candidate in $candidates) {
        try {
            $arguments = $candidate.Args
            $result = & $candidate.Exe @arguments -c 'import sys,venv,ssl; print(sys.executable if sys.version_info[:2] == (3,12) and sys.maxsize > 2**32 else "")' 2>$null
            if ($LASTEXITCODE -eq 0 -and $result -and (Test-Path -LiteralPath $result)) { return [string]$result }
        } catch {}
    }
    return $null
}
function Install-Python {
    $installer = Join-Path $stage 'python-3.12.10-amd64.exe'
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Write-Host 'Downloading Python 3.12.10 from python.org...'
    Invoke-WebRequest -UseBasicParsing -Uri 'https://www.python.org/ftp/python/3.12.10/python-3.12.10-amd64.exe' -OutFile $installer
    $hash = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash
    if ($hash -ne '67B5635E80EA51072B87941312D00EC8927C4DB9BA18938F7AD2D27B328B95FB') { throw 'Python installer checksum mismatch.' }
    $signature = Get-AuthenticodeSignature -LiteralPath $installer
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch 'Python Software Foundation') {
        throw 'Python installer signature could not be verified.'
    }
    $pythonDir = Join-Path $dataRoot 'Python312'
    $arguments = '/quiet InstallAllUsers=0 PrependPath=0 Include_launcher=0 Include_test=0 TargetDir="' + $pythonDir + '"'
    $result = Start-Process -FilePath $installer -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru
    if ($result.ExitCode -notin @(0,3010)) { throw "Python installation failed with exit code $($result.ExitCode)." }
    $python = Find-Python
    if (-not $python) { throw 'Python 3.12 was not available after installation.' }
    return $python
}
function Test-Engine {
    $python = Join-Path $engineRoot '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $python)) { return $false }
    if (-not (Test-Path -LiteralPath (Join-Path $engineRoot 'models\large-v3\model.bin'))) { return $false }
    try {
        & $python -c 'import sys; sys.path.insert(0,sys.argv[1]); from gpu_runtime import configure_cuda; configure_cuda(); import faster_whisper,av,PIL,numpy,ctranslate2; assert ctranslate2.get_cuda_device_count()>0' (Join-Path $engineRoot 'engine') 2>$null
        return ($LASTEXITCODE -eq 0)
    } catch { return $false }
}
function Update-Companion {
    $originalHashes = @{
        'captions.py' = '219C02F7F6C0A418779E45EBFDBB05B2C84B518AD64361D8F990A46E92DA772F'
        'render.py' = 'EC3901FF080782AF2BC2E673770D6EE1AB9D2136548C754CC53805F339F68578'
    }
    $changes = @()
    foreach ($name in $originalHashes.Keys) {
        $old = Join-Path (Join-Path $engineRoot 'engine') $name
        $new = Join-Path (Join-Path $companionSource 'engine') $name
        if (-not (Test-Path -LiteralPath $old) -or -not (Test-Path -LiteralPath $new)) { throw "Missing engine file: $name" }
        $hash = (Get-FileHash -LiteralPath $old -Algorithm SHA256).Hash
        if ($hash -eq (Get-FileHash -LiteralPath $new -Algorithm SHA256).Hash) { continue }
        if ($hash -ne $originalHashes[$name]) { throw "The existing $name was customized. Back it up before upgrading." }
        $changes += @{Old=$old; New=$new; Name=$name}
    }
    if (-not $changes.Count) { return }
    $exports = Join-Path $engineRoot 'exports'
    if (Test-Path -LiteralPath $exports) {
        $recent = Get-ChildItem -LiteralPath $exports -Recurse -File -ErrorAction SilentlyContinue |
            Where-Object { $_.LastWriteTime -gt (Get-Date).AddMinutes(-1) } | Select-Object -First 1
        if ($recent) { throw 'The engine may be processing a job. Wait for it to finish and retry.' }
    }
    $server = Join-Path $engineRoot 'engine\server.py'
    $running = @(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object {
        $_.Name -in @('python.exe','pythonw.exe') -and $_.CommandLine -and
        $_.CommandLine.IndexOf($server, [StringComparison]::OrdinalIgnoreCase) -ge 0
    })
    foreach ($process in ($running | Sort-Object ParentProcessId -Descending)) {
        $current = Get-CimInstance Win32_Process -Filter "ProcessId=$($process.ProcessId)" -ErrorAction SilentlyContinue
        if ($current -and $current.CommandLine -and $current.CommandLine.IndexOf($server, [StringComparison]::OrdinalIgnoreCase) -ge 0) {
            Stop-Process -Id $current.ProcessId -ErrorAction Stop
        }
    }
    $backup = Join-Path (Join-Path $dataRoot 'Backups') ('Engine-2025-' + [Guid]::NewGuid().ToString('N'))
    Assert-Under $backup (Join-Path $dataRoot 'Backups')
    New-Item -ItemType Directory -Path $backup -Force | Out-Null
    foreach ($change in $changes) { Copy-Item -LiteralPath $change.Old -Destination (Join-Path $backup $change.Name) }
    try {
        foreach ($change in $changes) { Copy-Item -LiteralPath $change.New -Destination $change.Old -Force }
    } catch {
        foreach ($change in $changes) { Copy-Item -LiteralPath (Join-Path $backup $change.Name) -Destination $change.Old -Force }
        throw
    }
    Write-Host "Previous engine files saved at $backup"
}
try {
    if (-not (Test-Path -LiteralPath $engineRoot)) {
        New-Item -ItemType Directory -Path $engineRoot -Force | Out-Null
        Copy-DirectoryContents $companionSource $engineRoot
    } else {
        foreach ($name in @('engine\server.py','engine\gpu_runtime.py','engine\requirements.txt','engine\requirements-gpu.txt','setup.ps1')) {
            $source = Join-Path $companionSource $name
            $installed = Join-Path $engineRoot $name
            if (-not (Test-Path -LiteralPath $installed) -or
                (Get-FileHash -LiteralPath $source).Hash -ne (Get-FileHash -LiteralPath $installed).Hash) {
                throw "Existing companion differs at $name. Preserve it and move it to a backup folder before installing."
            }
        }
        Update-Companion
    }
    if (-not (Test-Engine)) {
        $python = Find-Python
        if (-not $python) { $python = Install-Python }
        Write-Host 'Preparing NVIDIA libraries and Whisper. The download can be several GB.'
        & (Join-Path $engineRoot 'setup.ps1') -Install -InstallGpu -DownloadModel -Python $python
        if ($LASTEXITCODE -ne 0 -or -not (Test-Engine)) {
            throw 'Companion setup failed. Check the NVIDIA driver and the setup output.'
        }
    }
    $newPanel = Join-Path $stage 'panel'
    Copy-DirectoryContents $panelSource $newPanel
    Test-Panel $newPanel
    New-Item -ItemType Directory -Path $extensionRoot -Force | Out-Null
    $destination = Join-Path $extensionRoot $extensionName
    Assert-Under $destination $extensionRoot
    Assert-Under $newPanel $stage
    $backupRoot = Join-Path $dataRoot 'Backups'
    $backup = Join-Path $backupRoot ('CEP-2025-' + [Guid]::NewGuid().ToString('N'))
    Assert-Under $backup $backupRoot
    $previous = @()
    $installed = $false
    try {
        foreach ($name in @($extensionName, 'com.maiki.legenda-studio.cep.en', 'com.maiki.legenda-studio.hostprobe')) {
            $old = Join-Path $extensionRoot $name
            Assert-Under $old $extensionRoot
            if (-not (Test-Path -LiteralPath $old)) { continue }
            $oldManifest = Join-Path $old 'CSXS\manifest.xml'
            if (-not (Test-Path -LiteralPath $oldManifest)) { throw 'An existing extension folder is not recognized.' }
            [xml]$xml = Get-Content -LiteralPath $oldManifest -Raw
            if ($xml.ExtensionManifest.ExtensionBundleId -ne $name) { throw 'An existing extension ID does not match.' }
            New-Item -ItemType Directory -Path $backup -Force | Out-Null
            $saved = Join-Path $backup $name
            Assert-Under $saved $backup
            Move-Item -LiteralPath $old -Destination $saved
            $previous += @{Original=$old; Saved=$saved}
        }
        Move-Item -LiteralPath $newPanel -Destination $destination
        $installed = $true
        $registry = 'HKCU:\Software\Adobe\CSXS.12'
        if (-not (Test-Path -LiteralPath $registry)) { New-Item -Path $registry | Out-Null }
        New-ItemProperty -Path $registry -Name 'PlayerDebugMode' -Value '1' -PropertyType String -Force | Out-Null
    } catch {
        if ($installed) {
            Move-Item -LiteralPath $destination -Destination $newPanel
        }
        foreach ($entry in $previous) {
            Move-Item -LiteralPath $entry.Saved -Destination $entry.Original
        }
        throw
    }
    Write-Host 'Installed. Open Premiere and choose Window > Extensions > Legenda Studio CEP (Janela).'
    if ($previous.Count) { Write-Host "Previous panels saved at $backup" }
} finally {
    $fullStage = [IO.Path]::GetFullPath($stage)
    $fullRoot = [IO.Path]::GetFullPath($tempRoot).TrimEnd('\') + '\'
    if ($fullStage.StartsWith($fullRoot, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $fullStage)) {
        Remove-Item -LiteralPath $fullStage -Recurse -Force
    }
}
