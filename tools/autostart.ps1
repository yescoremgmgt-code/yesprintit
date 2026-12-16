# YES Print store - run as a background task that starts with Windows.
# Used by install-autostart.bat, uninstall-autostart.bat and restart-store.bat (they ask for admin rights).
param([ValidateSet('install', 'uninstall', 'restart', 'status')][string]$Action = 'status')

$ErrorActionPreference = 'Stop'
$TaskName = 'YES Print Store'
$Root = Split-Path -Parent $PSScriptRoot
$Runner = Join-Path $Root 'run-server.bat'

function Stop-StoreProcesses {
  Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue | Stop-ScheduledTask -ErrorAction SilentlyContinue
  # also stop the store if it was started another way (start.bat / npm start), so the port is free
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
    Where-Object { $_.CommandLine -like '*server\index.js*' -or $_.CommandLine -like '*server/index.js*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" |
    Where-Object { $_.CommandLine -like '*run-server.bat*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
}

switch ($Action) {
  'install' {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js is not installed (or not on the system PATH).' }
    Stop-StoreProcesses
    $act = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$Runner`"" -WorkingDirectory $Root
    $trg = New-ScheduledTaskTrigger -AtStartup
    $set = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
           -StartWhenAvailable -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
    $pri = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
    Register-ScheduledTask -TaskName $TaskName -Action $act -Trigger $trg -Settings $set -Principal $pri -Force | Out-Null
    Start-ScheduledTask -TaskName $TaskName
    Write-Host "Installed. The store now runs in the background and starts automatically with Windows."
  }
  'uninstall' {
    Stop-StoreProcesses
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "Removed. Use start.bat to run the store by hand."
  }
  'restart' {
    if (-not (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue)) { Write-Host 'Auto-start is not installed.'; break }
    Stop-StoreProcesses
    Start-ScheduledTask -TaskName $TaskName
    Write-Host 'Store restarted.'
  }
  'status' {
    $t = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($t) { Write-Host "Auto-start installed. State: $($t.State)" } else { Write-Host 'Auto-start not installed.' }
  }
}
