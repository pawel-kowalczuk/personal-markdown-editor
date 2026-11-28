# Test helper: brings a process window to the front, optionally sends keystrokes
# (WScript.Shell SendKeys syntax) and captures the window to a PNG.
# Usage: drive-window.ps1 -ProcessName <name> [-Keys "<keys>"] [-Out <file.png>] [-Wait <ms>]
param([string]$ProcessName, [string]$Keys = "", [string]$Out = "", [int]$Wait = 700)
Add-Type @"
using System; using System.Runtime.InteropServices;
public class DW { [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); }
"@
$p = Get-Process $ProcessName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { "process not found: $ProcessName"; exit 1 }
[DW]::ShowWindow($p.MainWindowHandle, 9) | Out-Null
[DW]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
Start-Sleep -Milliseconds 250
if ($Keys) {
  $sh = New-Object -ComObject WScript.Shell
  $sh.AppActivate($p.Id) | Out-Null
  Start-Sleep -Milliseconds 150
  $sh.SendKeys($Keys)
}
Start-Sleep -Milliseconds $Wait
if ($Out) {
  $p = Get-Process -Id $p.Id -ErrorAction SilentlyContinue
  if ($p -and $p.MainWindowHandle -ne 0) { & powershell -NoProfile -ExecutionPolicy Bypass -File "$PSScriptRoot\capture-window.ps1" -ProcessId $p.Id -Out $Out } else { "window closed" }
}
