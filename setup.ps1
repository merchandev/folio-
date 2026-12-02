$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (-not (Test-Path -LiteralPath '.env')) {
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $dbBytes = New-Object byte[] 24
    $sessionBytes = New-Object byte[] 48
    $rng.GetBytes($dbBytes)
    $rng.GetBytes($sessionBytes)
    $rng.Dispose()
    $dbSecret = [BitConverter]::ToString($dbBytes).Replace('-', '').ToLowerInvariant()
    $sessionSecret = [BitConverter]::ToString($sessionBytes).Replace('-', '').ToLowerInvariant()
    "POSTGRES_PASSWORD=$dbSecret`nJWT_SECRET=$sessionSecret`nPORT=8080`nSEED_DEMO=true" | Set-Content -LiteralPath '.env' -Encoding utf8
}
docker compose up -d --build --wait
if ($LASTEXITCODE -ne 0) { throw 'Docker no pudo completar el despliegue. Revisa docker compose logs.' }
Write-Host 'Folio está disponible en http://localhost:8080'
