$ErrorActionPreference = 'Stop'
$state = $env:PASEO_MOVE_STATE
$exe = $env:PASEO_MOVE_EXE
$dataRoot = $env:PASEO_MOVE_HOME
$supervisorId = [int]$env:PASEO_MOVE_SUPERVISOR
$workerId = [int]$env:PASEO_MOVE_WORKER
$lockFile = Join-Path $dataRoot 'paseo.pid'
$guard = $null
$desktop = $null
$closeRequested = $false
$failed = $false
$log = $null

function IsRunning([int]$processId) {
    return $null -ne (Get-Process -Id $processId -ErrorAction SilentlyContinue)
}

function ShowFailure {
    try {
        $popup = New-Object -ComObject WScript.Shell
        $logPath = Join-Path $state 'last-move.log'
        if ($env:PASEO_MOVE_LANGUAGE -eq 'zh') {
            $null = $popup.Popup("未完成移动。请查看日志。`n$logPath", 15, '工作区移动', 48)
        } else {
            $null = $popup.Popup("The move did not finish. See the log for details.`n$logPath", 15, 'Move workspace', 48)
        }
    } catch {}
}

try {
    $null = New-Item -ItemType Directory -Path $state -Force
    try { $guard = [IO.File]::Open((Join-Path $state 'move.lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
    catch [IO.IOException] { exit 1 }
    $log = Join-Path $state 'last-move.log'
    "$($env:PASEO_MOVE_JOB) [$(Get-Date -Format o)] $($env:PASEO_MOVE_WORKSPACE) -> $($env:PASEO_MOVE_TARGET)" | Set-Content -LiteralPath $log -Encoding UTF8
    # Let the RPC reply reach the desktop before requesting a normal quit.
    Start-Sleep -Seconds 2
    $daemon = Get-Content -LiteralPath $lockFile -Raw | ConvertFrom-Json
    if ($daemon.pid -ne $supervisorId -or $daemon.serverId -ne $env:PASEO_MOVE_HOST -or -not $daemon.desktopManaged) {
        throw 'Paseo 守护进程已经变化，请重新发起移动。'
    }
    $worker = Get-CimInstance Win32_Process -Filter "ProcessId=$workerId"
    if ($null -eq $worker -or $worker.ParentProcessId -ne $supervisorId -or $worker.ExecutablePath -ne $exe -or $worker.CommandLine -notlike '*daemon-worker.js*') {
        throw '无法确认 Paseo 后台进程。'
    }
    $desktopMatches = @(Get-CimInstance Win32_Process -Filter "Name='Paseo.exe'" | Where-Object {
        $_.ExecutablePath -eq $exe -and $_.CommandLine.Trim().Trim('"') -eq $exe
    })
    if ($desktopMatches.Count -ne 1) { throw '无法确认唯一的 Paseo 桌面窗口。' }
    $desktop = Get-Process -Id $desktopMatches[0].ProcessId
    $closeRequested = $desktop.CloseMainWindow()
    if (-not $closeRequested -or -not $desktop.WaitForExit(45000)) { throw 'Paseo 桌面没有正常退出。' }
    if ((IsRunning $supervisorId) -and (Test-Path -LiteralPath $lockFile)) {
        $daemon = Get-Content -LiteralPath $lockFile -Raw | ConvertFrom-Json
        if ($daemon.pid -eq $supervisorId -and $daemon.serverId -eq $env:PASEO_MOVE_HOST) {
            $cli = Join-Path (Split-Path -Parent $exe) 'resources/bin/paseo.cmd'
            $result = & $cli daemon stop --home $dataRoot --keep-terminals --timeout 15 2>&1
            $result | Add-Content -LiteralPath $log -Encoding UTF8
        }
    }
    $deadline = (Get-Date).AddSeconds(8)
    while (((IsRunning $supervisorId) -or (IsRunning $workerId)) -and (Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 400
    }
    if ((IsRunning $supervisorId) -or (IsRunning $workerId) -or (Test-Path -LiteralPath $lockFile)) {
        throw 'Paseo 后台进程仍在运行，或者有新的进程启动。'
    }
    $env:ELECTRON_RUN_AS_NODE = '1'
    $result = & $exe (Join-Path $PSScriptRoot 'workspace-move.cjs') 2>&1
    $result | Add-Content -LiteralPath $log -Encoding UTF8
    if ($LASTEXITCODE -ne 0) { throw '无法更新工作区索引。' }
    '工作区索引已更新。' | Add-Content -LiteralPath $log -Encoding UTF8
} catch {
    $failed = $true
    if ($log) { "错误：$($_.Exception.Message -replace '\s+', ' ')" | Add-Content -LiteralPath $log -Encoding UTF8 }
} finally {
    if ($closeRequested -and $desktop.HasExited) {
        Write-Output 'PASEO_REOPEN_DESKTOP'
    }
    if ($guard) { $guard.Dispose() }
}
if ($failed) {
    if ($closeRequested -and $desktop.HasExited) { ShowFailure }
    exit 1
}
