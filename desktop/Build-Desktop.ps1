param([switch]$CreateShortcut, [string]$Version = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if (-not $Version) { $Version = (Get-Content -Raw -LiteralPath (Join-Path $root 'package.json') | ConvertFrom-Json).version }
if ($Version -notmatch '^\d+\.\d+\.\d+$') { throw "Некорректная версия: $Version" }
$output = Join-Path $root "dist/AO Liana $Version"
$app = Join-Path $output 'app'
$runtime = Join-Path $output 'runtime'
$vendor = Join-Path $PSScriptRoot 'vendor'
$csc = 'C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (!(Test-Path $csc)) { throw 'Не найден компилятор .NET Framework.' }
$node = (Get-Command node -ErrorAction Stop).Source
$ffmpegBuild = 'ffmpeg-N-131233-gbb18a56c46-win64-lgpl'
$ffmpegUrl = 'https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/autobuild-2026-12-31-12-43/ffmpeg-N-131233-gbb18a56c46-win64-lgpl.zip'
$ffmpegSha = '13b6607671701befb647e216d7ddd6563228bbe458a976151857805ee802bc1e'
$ffmpegCache = Join-Path $env:LOCALAPPDATA 'AvalonAtlas\tools\ffmpeg'
$ffmpegExe = Join-Path $ffmpegCache 'ffmpeg.exe'
$ffmpegLicense = Join-Path $ffmpegCache 'LICENSE.txt'
if (!(Test-Path -LiteralPath $ffmpegExe) -or !(Test-Path -LiteralPath $ffmpegLicense)) {
    Write-Output 'Загрузка FFmpeg (статические сборки FFmpeg-Builds, LGPL win64)...'
    New-Item -ItemType Directory -Force -Path $ffmpegCache | Out-Null
    $ffmpegZip = Join-Path ([IO.Path]::GetTempPath()) ("ao-liana-ffmpeg-" + [guid]::NewGuid().ToString('N') + ".zip")
    $oldProgress = $ProgressPreference
    $ProgressPreference = 'SilentlyContinue'
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri $ffmpegUrl -OutFile $ffmpegZip -UseBasicParsing
        $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $ffmpegZip).Hash.ToLowerInvariant()
        if ($hash -ne $ffmpegSha) { throw "Контрольная сумма архива FFmpeg не совпадает: $hash" }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = [IO.Compression.ZipFile]::OpenRead($ffmpegZip)
        try {
            $prefix = "$ffmpegBuild/"
            $wanted = @{
                ($prefix + 'bin/ffmpeg.exe') = $ffmpegExe
                ($prefix + 'LICENSE.txt') = $ffmpegLicense
            }
            foreach ($entry in $zip.Entries) {
                $dest = $wanted[$entry.FullName]
                if ($dest) {
                    $tmp = $dest + '.tmp'
                    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $tmp, $true)
                    Move-Item -LiteralPath $tmp -Destination $dest -Force
                }
            }
        } finally { $zip.Dispose() }
        if (!(Test-Path -LiteralPath $ffmpegExe) -or !(Test-Path -LiteralPath $ffmpegLicense)) {
            throw 'В архиве FFmpeg не найдены bin/ffmpeg.exe или LICENSE.txt.'
        }
    } finally {
        $ProgressPreference = $oldProgress
        Remove-Item -LiteralPath $ffmpegZip -Force -ErrorAction SilentlyContinue
    }
}
& (Join-Path $PSScriptRoot 'MakeIcon.ps1')
if (Test-Path -LiteralPath $app) { Remove-Item -LiteralPath $app -Recurse -Force }
New-Item -ItemType Directory -Force -Path $output, $app, $runtime, (Join-Path $app 'assets'), (Join-Path $app 'data'), (Join-Path $app 'tools'), (Join-Path $output 'licenses') | Out-Null
$sources = @('index.html','app.js','style.css','server.js','data-sync.js','catalog-build.js','production.js','i18n.js','item-search.js','craft-saves.js','player-stats.js','valuation.js','loot-split.js','split-view.js','photon-capture.js','albion-tracker.js','capture-service.js','capture-view.js','npcap-install.js','npcap-install.ps1','trade-history.js','trade-view.js','kill-detail.js','kill-view.js','desktop-settings.js','settings-view.js','perf.js','mascot.js','buff-alert.js','update-service.js','discord-link.js','discord-presence.js','discord-gate.js','meta-builds.js','meta-view.js','route-planner.js','route-view.js','update-install.ps1','uninstall.ps1','overlay-view.js','overlay-service.js','overlay.html','overlay.js','overlay-ocr.ps1','discord-gate.html','discord-gate-page.js','market-view.js','macro-view.js','macro-settings.js','zone-map.js','replay-view.js','replay-settings.js','replay-service.js')
$dataFiles = @('dragon-data.json','extra-recipes.json','spell-effects.json','zones.json','recipes-source.json','names-source.json','item-names.json','item-index.json','city-bonuses.json','world-zones.json')
foreach ($file in $sources) { Copy-Item -LiteralPath (Join-Path $root "src/$file") -Destination $app -Force }
Copy-Item -LiteralPath (Join-Path $root 'package.json') -Destination $app -Force
foreach ($file in $dataFiles) { Copy-Item -LiteralPath (Join-Path $root "src/data/$file") -Destination (Join-Path $app 'data') -Force }
Get-ChildItem (Join-Path $root 'src/assets') -File | Copy-Item -Destination (Join-Path $app 'assets') -Force
Copy-Item -LiteralPath $node -Destination (Join-Path $runtime 'node.exe') -Force
foreach ($file in @('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll')) {
    Copy-Item -LiteralPath (Join-Path $vendor $file) -Destination $output -Force
}
Copy-Item -LiteralPath (Join-Path $vendor 'LICENSE.txt') -Destination (Join-Path $output 'licenses/WEBVIEW2-LICENSE.txt') -Force
Copy-Item -LiteralPath (Join-Path $vendor 'NOTICE.txt') -Destination (Join-Path $output 'licenses/WEBVIEW2-NOTICE.txt') -Force
Copy-Item -LiteralPath (Join-Path $vendor 'NODE-LICENSE.txt') -Destination (Join-Path $output 'licenses') -Force
Copy-Item -LiteralPath $ffmpegExe -Destination (Join-Path $app 'tools/ffmpeg.exe') -Force
Copy-Item -LiteralPath $ffmpegLicense -Destination (Join-Path $output 'licenses/FFMPEG-LICENSE.txt') -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'FFMPEG-NOTICE.txt') -Destination (Join-Path $output 'licenses/FFMPEG-NOTICE.txt') -Force
Copy-Item -LiteralPath (Join-Path $root 'MAP-DATA-LICENSE.txt') -Destination (Join-Path $output 'licenses') -Force
Copy-Item -LiteralPath (Join-Path $root 'LICENSE') -Destination (Join-Path $output 'licenses/AO-LIANA-LICENSE.txt') -Force
Copy-Item -LiteralPath (Join-Path $root 'SECURITY.md') -Destination $output -Force
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README.txt') -Destination $output -Force
$manifestSource = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'AtlasHost.manifest')
$manifestPath = Join-Path ([IO.Path]::GetTempPath()) ("ao-liana-manifest-" + [guid]::NewGuid().ToString('N') + ".manifest")
$manifestText = [regex]::Replace($manifestSource, '(<assemblyIdentity\s+version=")[^"]+(")', ('${1}' + $Version + '.0${2}'))
[IO.File]::WriteAllText($manifestPath, $manifestText, (New-Object System.Text.UTF8Encoding($false)))
$exe = Join-Path $output 'AO Liana.exe'
$compilerArgs = @('/nologo','/target:winexe','/platform:x64','/optimize+',("/out:" + $exe),
    ("/win32manifest:" + $manifestPath),
    ("/win32icon:" + (Join-Path $PSScriptRoot 'atlas.ico')),
    '/reference:System.dll','/reference:System.Core.dll','/reference:System.Drawing.dll','/reference:System.Windows.Forms.dll','/reference:System.Web.Extensions.dll',
    ("/reference:" + (Join-Path $vendor 'Microsoft.Web.WebView2.Core.dll')),
    ("/reference:" + (Join-Path $vendor 'Microsoft.Web.WebView2.WinForms.dll')), (Join-Path $PSScriptRoot 'AtlasHost.cs'))
try {
    & $csc @compilerArgs
    if ($LASTEXITCODE -ne 0) { throw 'Ошибка компиляции Windows-приложения.' }
} finally {
    Remove-Item -LiteralPath $manifestPath -Force -ErrorAction SilentlyContinue
}
$captureExe = Join-Path $app 'capture-host.exe'
$captureArgs = @('/nologo','/target:exe','/platform:x64','/optimize+',("/out:" + $captureExe), (Join-Path $PSScriptRoot 'CaptureHost.cs'))
& $csc @captureArgs
if ($LASTEXITCODE -ne 0) { throw 'Ошибка компиляции модуля захвата трафика.' }
$replayExe = Join-Path $app 'replay-host.exe'
$replayArgs = @('/nologo','/target:exe','/platform:x64','/optimize+',("/out:" + $replayExe),
    '/reference:System.dll','/reference:System.Core.dll','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll',
    (Join-Path $PSScriptRoot 'ReplayHost.cs'))
& $csc @replayArgs
if ($LASTEXITCODE -ne 0) { throw 'Ошибка компиляции модуля откатов (ReplayHost).' }
Copy-Item -LiteralPath $replayExe -Destination (Join-Path $PSScriptRoot 'replay-host.exe') -Force
if ($CreateShortcut) {
    $desktop = [Environment]::GetFolderPath('DesktopDirectory')
    $shortcutPath = Join-Path $desktop 'AO Liana.lnk'
    if (Test-Path $shortcutPath) { throw "Ярлык уже существует: $shortcutPath" }
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = $exe
    $shortcut.WorkingDirectory = $output
    $shortcut.IconLocation = "$exe,0"
    $shortcut.Description = 'AO Liana for Albion Online'
    $shortcut.Save()
    Write-Output "Ярлык создан: $shortcutPath"
}
Write-Output "Приложение собрано: $exe"
