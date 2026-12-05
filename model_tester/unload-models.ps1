<#
  Unloads models from LM Studio's memory via the native REST API.

    POST /api/v1/models/unload  { "instance_id": "..." }

  Called by unload-models.bat. Requires LM Studio 0.4.0 or newer; on older
  builds it falls back to the `lms` CLI if that is on PATH.

  Examples:
    .\unload-models.ps1                 # unload everything
    .\unload-models.ps1 -Keep qwen3-8b  # unload everything except this model
#>

param(
    [string]$Keep = '',
    [int]$Port = 1234,
    [string]$ServerHost = 'localhost',
    [string]$Token = $env:LM_API_TOKEN
)

$ErrorActionPreference = 'Stop'
$base = "http://${ServerHost}:${Port}"

# Only Authorization goes in here on purpose: Windows PowerShell 5.1 objects to
# Content-Type being passed as a header, so it is set via -ContentType instead.
$headers = @{}
if ($Token) { $headers['Authorization'] = "Bearer $Token" }

function Get-StatusCode($err) {
    # Windows PowerShell 5.1 and PowerShell 7 expose this differently.
    try { return [int]$err.Exception.Response.StatusCode.value__ } catch { }
    try { return [int]$err.Exception.Response.StatusCode } catch { }
    return 0
}

function Invoke-LmsFallback {
    $lms = Get-Command lms -ErrorAction SilentlyContinue
    if (-not $lms) {
        Write-Host '   [X] This LM Studio has no /api/v1 model API (needs 0.4.0+),' -ForegroundColor Red
        Write-Host '       and the "lms" CLI was not found on PATH either.' -ForegroundColor Red
        Write-Host '       Install it from LM Studio: Developer -> Install lms CLI.'
        return 1
    }
    Write-Host '   [!] No /api/v1 model API - falling back to the lms CLI.' -ForegroundColor Yellow
    if ($Keep) {
        Write-Host "       The CLI cannot keep one model selectively; unloading all." -ForegroundColor Yellow
    }
    & lms unload --all
    if ($LASTEXITCODE -ne 0) { return 1 }
    Write-Host '   [OK] lms unload --all finished.' -ForegroundColor Green
    return 0
}

Write-Host ''
Write-Host '   LM Studio - unload models' -ForegroundColor Cyan
Write-Host '   ========================='
Write-Host ''
Write-Host "   Server : $base"
if ($Keep) { Write-Host "   Keeping: $Keep" }
Write-Host ''

# ------------------------------------------------------------ what is loaded?
try {
    $response = Invoke-RestMethod -Uri "$base/api/v1/models" -Headers $headers -Method Get -TimeoutSec 15
}
catch {
    $code = Get-StatusCode $_
    if ($code -eq 404 -or $code -eq 501) {
        exit (Invoke-LmsFallback)
    }
    if ($code -eq 401 -or $code -eq 403) {
        Write-Host '   [X] LM Studio rejected the request (authentication).' -ForegroundColor Red
        Write-Host '       Set the token first:  set LM_API_TOKEN=your-token'
        exit 1
    }
    Write-Host "   [X] Cannot reach LM Studio at $base" -ForegroundColor Red
    Write-Host '       Open LM Studio - Developer - Local Server and press Start.'
    Write-Host "       Details: $($_.Exception.Message)" -ForegroundColor DarkGray
    exit 1
}

$instances = @()
foreach ($model in $response.models) {
    foreach ($inst in $model.loaded_instances) {
        if (-not $inst.id) { continue }
        $instances += [pscustomobject]@{
            Id   = [string]$inst.id
            Key  = [string]$model.key
            Name = [string]$model.display_name
        }
    }
}

if ($instances.Count -eq 0) {
    Write-Host '   [OK] Nothing is loaded - the GPU is already free.' -ForegroundColor Green
    exit 0
}

Write-Host "   Loaded instances: $($instances.Count)"
foreach ($i in $instances) { Write-Host "     - $($i.Id)" -ForegroundColor DarkGray }
Write-Host ''

# ------------------------------------------------------------------- unload --
$keepLower = $Keep.Trim().ToLower()
$failed = 0
$done = 0
$kept = 0

foreach ($inst in $instances) {
    $isKeeper = $keepLower -and (
        $inst.Id.ToLower() -eq $keepLower -or
        $inst.Key.ToLower() -eq $keepLower -or
        $inst.Id.ToLower().StartsWith("$keepLower@") -or
        $inst.Key.ToLower().StartsWith("$keepLower@")
    )

    if ($isKeeper) {
        Write-Host "   [=] keeping  $($inst.Id)" -ForegroundColor Cyan
        $kept++
        continue
    }

    try {
        $body = @{ instance_id = $inst.Id } | ConvertTo-Json -Compress
        Invoke-RestMethod -Uri "$base/api/v1/models/unload" -Headers $headers -Method Post `
            -ContentType 'application/json' -Body $body -TimeoutSec 120 | Out-Null
        Write-Host "   [OK] unloaded $($inst.Id)" -ForegroundColor Green
        $done++
    }
    catch {
        Write-Host "   [X] failed to unload $($inst.Id): $($_.Exception.Message)" -ForegroundColor Red
        $failed++
    }
}

Write-Host ''
if ($Keep -and $kept -eq 0) {
    Write-Host "   [!] '$Keep' was not among the loaded models - nothing was kept." -ForegroundColor Yellow
}
Write-Host "   Unloaded: $done   Kept: $kept   Failed: $failed"
Write-Host ''

if ($failed -gt 0) { exit 1 }
exit 0
