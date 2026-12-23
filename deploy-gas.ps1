$ErrorActionPreference = "Stop"

Write-Host "1. Building frontend into backend/Index.html..." -ForegroundColor Cyan
Push-Location "$PSScriptRoot\frontend"
npm run build:gas
$code = $LASTEXITCODE
Pop-Location
if ($code -ne 0) { exit $code }

Write-Host "2. Pushing backend/*.gs and Index.html to Google Apps Script..." -ForegroundColor Cyan
Push-Location "$PSScriptRoot\backend"
npx --yes @google/clasp push --force
if ($LASTEXITCODE -ne 0) { Pop-Location; exit $LASTEXITCODE }

Write-Host "3. Updating live Web App deployment..." -ForegroundColor Cyan
npx --yes @google/clasp deploy -i AKfycbzYuwl4rh4OwsUfJSoUGDRpvrs_XUds4xrBMkcN5ap2Oygzh-hostHeI47-m3SEWAAmMw -d "Updated from local workspace"
$deployCode = $LASTEXITCODE
Pop-Location
if ($deployCode -ne 0) { exit $deployCode }

Write-Host "Done! Live URL: https://script.google.com/macros/s/AKfycbzYuwl4rh4OwsUfJSoUGDRpvrs_XUds4xrBMkcN5ap2Oygzh-hostHeI47-m3SEWAAmMw/exec" -ForegroundColor Green
