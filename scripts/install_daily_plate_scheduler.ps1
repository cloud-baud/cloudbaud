# Installs (idempotently) the daily 5:00 AM Windows Scheduled Task for CloudBaud "What's on my plate".
$ErrorActionPreference = 'Stop'

$TaskName = 'CloudBaudDailyPlate'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoRoot = (Resolve-Path (Join-Path $ScriptDir '..')).Path
$NodeExe = (Get-Command node -ErrorAction Stop).Source
$UserId = "$env:USERDOMAIN\$env:USERNAME"

$Action = New-ScheduledTaskAction `
  -Execute $NodeExe `
  -Argument '--env-file=.env scripts/refresh_daily_plate.mjs' `
  -WorkingDirectory $RepoRoot

$Trigger = New-ScheduledTaskTrigger -Daily -At 5:00AM

$Settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 5) `
  -MultipleInstances IgnoreNew

$Principal = New-ScheduledTaskPrincipal -UserId $UserId -LogonType Interactive -RunLevel Limited

Register-ScheduledTask `
  -TaskName $TaskName `
  -Action $Action `
  -Trigger $Trigger `
  -Settings $Settings `
  -Principal $Principal `
  -Description 'Refreshes the CloudBaud "What''s on my plate" daily task briefing at 5:00 AM local time.' `
  -Force | Out-Null

$Task = Get-ScheduledTask -TaskName $TaskName
$Info = Get-ScheduledTaskInfo -TaskName $TaskName

[PSCustomObject]@{
  TaskName       = $Task.TaskName
  State          = $Task.State
  NextRunTime    = $Info.NextRunTime
  LastRunTime    = $Info.LastRunTime
  LastTaskResult = $Info.LastTaskResult
} | Format-List
