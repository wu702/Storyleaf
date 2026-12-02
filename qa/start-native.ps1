param([Parameter(Mandatory)][string]$Root)
$ErrorActionPreference='Stop'
$base=(Resolve-Path -LiteralPath $Root).Path
if ((Split-Path $base -Leaf) -ne 'storyleaf-release-hosts') {throw 'Unexpected lab root'}
$dir=Join-Path $base 'native'
$exe=Join-Path $dir 'TauriTavern.exe'
$portableHashes=@(
    '22031eb1d6dc6a3a517091d0cbcedeb6c4f9a1355cf0be84d2f46abd8fad815d' # v2.5.0
    '4ab371dbcbd6ba1f7f78ebd8a121f47e6e9c4bc6c23e7ab97d0921f834a2bf73' # v2.5.1
)
if ((Get-FileHash -LiteralPath $exe).Hash -notin $portableHashes) {throw 'Unexpected portable binary'}
if (Get-Process TauriTavern -ErrorAction SilentlyContinue) {throw 'Another TauriTavern instance is running'}
if (Get-NetTCPConnection -State Listen -LocalPort 19841 -ErrorAction SilentlyContinue) {throw 'Lab debugging port is occupied'}
$psi=[Diagnostics.ProcessStartInfo]::new($exe)
$psi.UseShellExecute=$false
$psi.WorkingDirectory=$dir
$psi.WindowStyle='Hidden'
$psi.Environment['TAURITAVERN_RUNTIME_MODE']='portable'
$psi.Environment['WEBVIEW2_USER_DATA_FOLDER']=Join-Path $dir 'webview-profile'
$psi.Environment['WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS']='--remote-debugging-address=127.0.0.1 --remote-debugging-port=19841 --disable-background-networking'
$proc=[Diagnostics.Process]::Start($psi)
$proc.Id | Set-Content -LiteralPath (Join-Path $dir 'lab.pid')


$deadline=[DateTime]::UtcNow.AddSeconds(60)
while ([DateTime]::UtcNow -lt $deadline) {
    if ($proc.HasExited) {throw 'Isolated native process exited before its WebView was ready'}
    try {
        $targets=Invoke-RestMethod -Uri 'http://127.0.0.1:19841/json/list' -TimeoutSec 2
        if ($targets | Where-Object url -eq 'http://tauri.localhost/') {return}
    } catch { }
    Start-Sleep -Milliseconds 250
}
throw 'Timed out waiting for the isolated WebView'
