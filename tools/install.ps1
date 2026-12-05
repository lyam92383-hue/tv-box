# TV Box - installation : prépare le profil Edge dédié et crée les raccourcis.
param([switch]$NoShortcuts)
$ErrorActionPreference = 'Stop'
$root    = Split-Path -Parent $PSScriptRoot
$ext     = Join-Path $root 'extension'
$prof    = Join-Path $env:LOCALAPPDATA 'TVBox\Profil'
$extId   = 'ndbgbnelkhdkejpmaedmbnlmmpgeikfo'
$edge    = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") |
           Where-Object { Test-Path $_ } | Select-Object -First 1
# Sans Edge, TV Box.exe utilisera Opera, Chrome ou Brave : seuls les raccourcis sont créés.

Write-Host ""
Write-Host "  TV Box - installation" -ForegroundColor Cyan
Write-Host "  ---------------------"

# Fichiers téléchargés depuis Internet (ZIP GitHub) : on retire le blocage Windows
Get-ChildItem $root -Recurse -File -ErrorAction SilentlyContinue | Unblock-File -ErrorAction SilentlyContinue

if ($edge) {
# Ferme une TV Box déjà ouverte
Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*TVBox\Profil*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 800

# 1) Edge garde une extension "locale" active seulement si le mode développeur est allumé dans le profil.
Write-Host "  - Préparation du profil Edge dédié ($prof)"
New-Item -ItemType Directory -Force $prof | Out-Null
$port = 9555
$argLine = "--headless=new --user-data-dir=`"$prof`" --load-extension=`"$ext`" --remote-debugging-port=$port --no-first-run --no-default-browser-check"
$proc = Start-Process -FilePath $edge -ArgumentList $argLine -PassThru

function Send-Cdp($wsUrl, $method, $params) {
  $ws = New-Object System.Net.WebSockets.ClientWebSocket
  $ws.ConnectAsync([Uri]$wsUrl, [Threading.CancellationToken]::None).Wait()
  $msg = @{ id = 1; method = $method; params = $params } | ConvertTo-Json -Depth 5 -Compress
  $bytes = [Text.Encoding]::UTF8.GetBytes($msg)
  $ws.SendAsync((New-Object ArraySegment[byte] -ArgumentList (, $bytes)), 'Text', $true, [Threading.CancellationToken]::None).Wait()
  $buf = New-Object byte[] 65536
  $sb = New-Object Text.StringBuilder
  do {
    $res = $ws.ReceiveAsync((New-Object ArraySegment[byte] -ArgumentList (, $buf)), [Threading.CancellationToken]::None)
    if (-not $res.Wait(10000)) { break }
    [void]$sb.Append([Text.Encoding]::UTF8.GetString($buf, 0, $res.Result.Count))
  } while (-not $res.Result.EndOfMessage)
  try { $ws.CloseAsync('NormalClosure', '', [Threading.CancellationToken]::None).Wait(2000) | Out-Null } catch {}
  return $sb.ToString()
}

$ok = $false
for ($i = 0; $i -lt 40 -and -not $ok; $i++) {
  Start-Sleep -Milliseconds 500
  try {
    $page = (Invoke-RestMethod "http://127.0.0.1:$port/json/list") | Where-Object { $_.type -eq 'page' } | Select-Object -First 1
    if ($page) {
      if ($page.url -notlike 'edge://extensions*') { Send-Cdp $page.webSocketDebuggerUrl 'Page.navigate' @{ url = 'edge://extensions/' } | Out-Null }
      Start-Sleep -Milliseconds 1500
      $r = Send-Cdp $page.webSocketDebuggerUrl 'Runtime.evaluate' @{
        expression   = "new Promise(r => chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode: true}, () => chrome.developerPrivate.getProfileConfiguration(c => r(String(c.inDeveloperMode)))))"
        awaitPromise = $true; returnByValue = $true }
      if ($r -match '"value":"true"') { $ok = $true }
    }
  } catch {}
}
Start-Sleep -Seconds 2
try {
  $ver = Invoke-RestMethod "http://127.0.0.1:$port/json/version"
  Send-Cdp $ver.webSocketDebuggerUrl 'Browser.close' @{} | Out-Null
} catch {}
Start-Sleep -Seconds 2
if (-not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
if ($ok) { Write-Host "  - Mode développeur activé dans le profil TV Box" -ForegroundColor Green }
else { Write-Host "  ! Impossible d'activer le mode développeur automatiquement (voir LISEZ-MOI)." -ForegroundColor Yellow }

}
else { Write-Host "  - Edge absent : TV Box utilisera Opera, Chrome ou Brave" }

# 2) Raccourcis Bureau + menu Démarrer (vers TV Box.exe s'il existe, sinon directement vers Edge)
if ($NoShortcuts) { exit 0 }
$exe = Join-Path $root 'TV Box.exe'
$lnkArgs = "--user-data-dir=`"$prof`" --load-extension=`"$ext`" --start-fullscreen --no-first-run --no-default-browser-check " +
        "--silent-debugger-extension-api --autoplay-policy=no-user-gesture-required --hide-crash-restore-bubble " +
        "chrome-extension://$extId/home.html"
$shell = New-Object -ComObject WScript.Shell
$targets = @([Environment]::GetFolderPath('Desktop'), (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'))
foreach ($dir in $targets) {
  $lnk = $shell.CreateShortcut((Join-Path $dir 'TV Box.lnk'))
  if (Test-Path $exe) { $lnk.TargetPath = $exe; $lnk.Arguments = '' }
  else { if (-not $edge) { Write-Host "TV Box.exe introuvable." -ForegroundColor Red; exit 1 }; $lnk.TargetPath = $edge; $lnk.Arguments = $lnkArgs }
  $lnk.WorkingDirectory = $root
  $lnk.IconLocation = (Join-Path $root 'tools\tvbox.ico') + ',0'
  $lnk.Description = 'TV Box - interface TV pilotable à la manette'
  $lnk.Save()
}
Write-Host "  - Raccourci « TV Box » créé sur le Bureau et dans le menu Démarrer" -ForegroundColor Green
Write-Host ""
Write-Host "  Terminé ! Double-clique sur « TV Box » pour lancer." -ForegroundColor Cyan
Write-Host ""
