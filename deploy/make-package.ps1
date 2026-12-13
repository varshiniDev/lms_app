# Builds the Hostinger upload package:  deploy\foundix-lms-hostinger.zip
#   powershell -ExecutionPolicy Bypass -File deploy\make-package.ps1
# Contents: the Node.js server (backend) + the built React app in public\. No .env, tests, uploads or node_modules
# (Hostinger runs "npm install" itself; settings are entered in hPanel, never uploaded in the zip).
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$stage = Join-Path $PSScriptRoot "build\foundix-lms"
$zip = Join-Path $PSScriptRoot "foundix-lms-hostinger.zip"
$env:Path = "C:\Program Files\nodejs;" + $env:Path

Write-Host "1/3 Building the web app..."
Push-Location (Join-Path $root "frontend")
npm.cmd run build | Out-Host
if ($LASTEXITCODE -ne 0) { throw "Frontend build failed" }
Pop-Location

Write-Host "2/3 Collecting files..."
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force $stage | Out-Null
$b = Join-Path $root "backend"
Copy-Item (Join-Path $b "package.json"), (Join-Path $b "package-lock.json"), (Join-Path $b ".env.example") $stage
Copy-Item (Join-Path $b "src") (Join-Path $stage "src") -Recurse
Copy-Item (Join-Path $root "frontend\dist") (Join-Path $stage "public") -Recurse
Copy-Item (Join-Path $PSScriptRoot "HOSTINGER-SETTINGS.txt") $stage -ErrorAction SilentlyContinue

Write-Host "3/3 Zipping..."
if (Test-Path $zip) { Remove-Item $zip -Force }
# tar (built into Windows 10/11) writes forward-slash paths that Linux servers unpack correctly
Push-Location $stage
& "$env:SystemRoot\System32\tar.exe" -a -cf $zip *
if ($LASTEXITCODE -ne 0) { throw "zip failed" }
Pop-Location
$mb = [Math]::Round((Get-Item $zip).Length / 1MB, 2)
Write-Host "Done: $zip ($mb MB)"
