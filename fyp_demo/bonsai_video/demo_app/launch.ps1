$ErrorActionPreference = 'Stop'
$playerPage = Join-Path $PSScriptRoot 'index.html'
$moviePath = Join-Path (Split-Path -Parent $PSScriptRoot) 'bonsai_demo.mp4'
if (-not (Test-Path -LiteralPath $moviePath)) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show('Keep the demo_app folder beside the original bonsai_demo.mp4.', 'BONSAI player') | Out-Null
    exit 1
}
$browserPaths = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe"
)
$browserExe = $browserPaths | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
$pageUrl = ([System.Uri]$playerPage).AbsoluteUri
if ($browserExe) {
    # This visible window is the application the user is launching.
    Start-Process -FilePath $browserExe -ArgumentList @("--app=`"$pageUrl`"", '--start-maximized') -WindowStyle Normal
} else {
    Start-Process -FilePath $playerPage
}
