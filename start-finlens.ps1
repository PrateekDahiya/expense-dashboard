param([switch]$NoOpen)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $Root

$Url = 'http://127.0.0.1:4173'
$LogOut = Join-Path $Root 'server\finlens-start.log'
$LogErr = Join-Path $Root 'server\finlens-start.err'

function Test-FinLens {
  try {
    $res = Invoke-WebRequest -UseBasicParsing -Uri ($Url + '/api/health') -TimeoutSec 2
    return ($res.StatusCode -eq 200)
  } catch { return $false }
}

function Open-FinLens {
  if ($NoOpen) { return }
  $browsers = @(
    'C:\Program Files\Google\Chrome\Application\chrome.exe',
    'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
    'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
    'C:\Program Files\Microsoft\Edge\Application\msedge.exe'
  )
  $browser = $browsers | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if ($browser) { Start-Process -FilePath $browser -ArgumentList @($Url) }
  else { Start-Process -FilePath $Url }
}

if (Test-FinLens) {
  Open-FinLens
  exit 0
}

if (-not (Test-Path -LiteralPath (Join-Path $Root 'node_modules'))) {
  & npm install --no-audit --no-fund *> $LogOut
}
if (-not (Test-Path -LiteralPath (Join-Path $Root 'dist\index.html'))) {
  & npm run build *>> $LogOut
}

$proc = Start-Process -FilePath 'node' -ArgumentList @('server/server.mjs') -WorkingDirectory $Root -WindowStyle Hidden -PassThru -RedirectStandardOutput $LogOut -RedirectStandardError $LogErr
$deadline = (Get-Date).AddSeconds(90)
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Milliseconds 500
  if (Test-FinLens) {
    Open-FinLens
    exit 0
  }
  if ($proc.HasExited) { break }
}

Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.MessageBox]::Show("FinLens could not start.`n`nCheck:" + "`n" + $LogOut + "`n" + $LogErr, 'FinLens', 'OK', 'Error') | Out-Null
exit 1
