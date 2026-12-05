<#
  Collects the real hardware specification into rig.json, next to this script.

  The dashboard runs in a browser, which can only see a blurred version of the
  machine: a coarse memory bucket and whichever GPU happens to render the page.
  This script asks Windows directly, so the benchmark report can state the
  actual rig instead of an approximation.

  Nothing here leaves the machine — the file is read by the local dashboard only.
#>

param(
    [string]$OutFile = (Join-Path $PSScriptRoot 'rig.json')
)

$ErrorActionPreference = 'Stop'

Write-Host ''
Write-Host '   LM Studio benchmark - rig survey' -ForegroundColor Cyan
Write-Host '   ================================='
Write-Host ''

function Get-CimSafe($class) {
    try { return Get-CimInstance -ClassName $class -ErrorAction Stop } catch { return $null }
}

# ------------------------------------------------------------------- CPU ----
$cpuInfo = Get-CimSafe 'Win32_Processor'
$cpu = @($cpuInfo)[0]
$cpuName = if ($cpu) { ($cpu.Name -replace '\s+', ' ').Trim() } else { 'unknown' }
$cores = if ($cpu) { [int]($cpuInfo | Measure-Object -Property NumberOfCores -Sum).Sum } else { 0 }
$threads = if ($cpu) { [int]($cpuInfo | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum } else { 0 }

# ------------------------------------------------------------------- RAM ----
$cs = Get-CimSafe 'Win32_ComputerSystem'
$ramGb = if ($cs) { [math]::Round($cs.TotalPhysicalMemory / 1GB, 1) } else { 0 }

# ------------------------------------------------------------------ GPUs ----
# Win32_VideoController reports AdapterRAM as a 32-bit value, so anything above
# 4 GB is wrong. The registry holds the true size, so prefer that when present.
$gpus = @()
foreach ($v in @(Get-CimSafe 'Win32_VideoController')) {
    if (-not $v.Name) { continue }
    $vram = $null

    try {
        $key = Get-ChildItem 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}' -ErrorAction Stop |
            Where-Object { (Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue).DriverDesc -eq $v.Name } |
            Select-Object -First 1
        if ($key) {
            $qm = (Get-ItemProperty $key.PSPath -ErrorAction SilentlyContinue).'HardwareInformation.qwMemorySize'
            if ($qm) { $vram = [math]::Round($qm / 1GB, 1) }
        }
    } catch { }

    if (-not $vram -and $v.AdapterRAM -and $v.AdapterRAM -gt 0) {
        $vram = [math]::Round($v.AdapterRAM / 1GB, 1)
    }

    $gpus += [ordered]@{
        name   = $v.Name
        vramGb = $vram
        driver = $v.DriverVersion
    }
}

# -------------------------------------------------------------------- OS ----
$os = Get-CimSafe 'Win32_OperatingSystem'
$osName = if ($os) { "$($os.Caption) $($os.Version)".Trim() } else { [string]$env:OS }

# ------------------------------------------------------------- LM Studio ----
$lmVersion = $null
$survey = $null
$lms = Get-Command lms -ErrorAction SilentlyContinue
if ($lms) {
    try { $lmVersion = (& lms version 2>&1 | Out-String).Trim() } catch { }
    # The one hardware view LM Studio itself exposes - CLI only, no REST endpoint.
    try { $survey = (& lms runtime survey 2>&1 | Out-String).Trim() } catch { }
}

# ------------------------------------------------------------------ write ---
$rig = [ordered]@{
    collectedAt      = (Get-Date).ToString('s')
    cpu              = $cpuName
    cpuCores         = $cores
    cpuThreads       = $threads
    ramGb            = $ramGb
    gpus             = $gpus
    os               = $osName
    lmStudioVersion  = $lmVersion
    runtimeSurvey    = $survey
}

$rig | ConvertTo-Json -Depth 5 | Set-Content -Path $OutFile -Encoding UTF8

Write-Host "   CPU  : $cpuName" -ForegroundColor Green
Write-Host "          $cores cores / $threads threads"
Write-Host "   RAM  : $ramGb GB"
foreach ($g in $gpus) {
    $vramText = if ($g.vramGb) { "$($g.vramGb) GB" } else { 'VRAM unknown' }
    Write-Host "   GPU  : $($g.name)  [$vramText]"
}
Write-Host "   OS   : $osName"
if ($lmVersion) { Write-Host "   LM   : $lmVersion" }
Write-Host ''
Write-Host "   Written to: $OutFile" -ForegroundColor Green
Write-Host '   Restart the dashboard (start.bat) to pick it up.'
Write-Host ''
