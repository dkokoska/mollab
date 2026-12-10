param(
    [switch]$SkipPdf,
    [switch]$DemoOnly,
    [int]$ProjectId = 0,
    [int]$MaxCompounds = 30
)

$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RootDir "backend"
$FrontendDir = Join-Path $RootDir "frontend"
$ExportsDir = Join-Path $RootDir "exports"
$PythonExe = Join-Path $BackendDir ".venv\Scripts\python.exe"
$GeneratorScript = Join-Path $BackendDir "scripts\build_shareables.py"

if (!(Test-Path $ExportsDir)) {
    New-Item -ItemType Directory -Path $ExportsDir -Force | Out-Null
}

$pyArgs = @($GeneratorScript, "--max-compounds", "$MaxCompounds")
if ($DemoOnly) {
    $pyArgs += "--demo-only"
}
if ($ProjectId -gt 0) {
    $pyArgs += @("--project-id", "$ProjectId")
}
if ($SkipPdf) {
    $pyArgs += "--skip-pdf"
}

Write-Host "1/3 Generating embeddedData JSON, Dossier HTML, and Dossier PDF..." -ForegroundColor Cyan
& $PythonExe @pyArgs
if ($LASTEXITCODE -ne 0) {
    throw "build_shareables.py failed with exit code $LASTEXITCODE."
}

Write-Host "2/3 Building single-file offline HTML (exports/mollab-portable.html)..." -ForegroundColor Cyan
$env:MOLLAB_PORTABLE_DEMO = if ($DemoOnly) { "1" } else { "0" }
Push-Location $FrontendDir
try {
    & npm.cmd run build:portable
    if ($LASTEXITCODE -ne 0) {
        throw "Portable build failed with exit code $LASTEXITCODE."
    }

    Write-Host "3/3 Rebuilding unified server bundle (frontend/dist)..." -ForegroundColor Cyan
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) {
        throw "Standard frontend build failed with exit code $LASTEXITCODE."
    }
} finally {
    Remove-Item Env:MOLLAB_PORTABLE_DEMO -ErrorAction SilentlyContinue
    Pop-Location
}

$PortableBuilt = Join-Path $ExportsDir "portable_build\index.html"
$PortableTarget = Join-Path $ExportsDir "mollab-portable.html"
if (Test-Path $PortableBuilt) {
    Copy-Item -Path $PortableBuilt -Destination $PortableTarget -Force
    Remove-Item -Path (Join-Path $ExportsDir "portable_build") -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host ""
Write-Host "Shareables ready in ${ExportsDir}:" -ForegroundColor Green
Get-ChildItem $ExportsDir | ForEach-Object {
    Write-Host ("  - {0} ({1:N0} KB)" -f $_.Name, ($_.Length / 1KB)) -ForegroundColor White
}
