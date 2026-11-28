# Test helper: clicks a dialog button of a process's main window by control id
# (NSIS: 1 = Next/Install/Finish, 2 = Cancel, 3 = Back) or toggles a checkbox by text.
# Usage: click-button.ps1 -ProcessName <name> [-Id 1] [-Checkbox "<text>" -State 0|1]
param([string]$ProcessName, [int]$Id = 1, [string]$Checkbox = "", [int]$State = -1)
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class CB {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, int msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public static IntPtr FindByText(IntPtr parent, string text) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(parent, (h, l) => { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); if (sb.ToString().Replace("&", "").Contains(text)) { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
  public static string Text(IntPtr h) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); return sb.ToString(); }
}
"@
$p = Get-Process $ProcessName -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { "process not found"; exit 1 }
if ($Checkbox) {
  $h = [CB]::FindByText($p.MainWindowHandle, $Checkbox)
  if ($h -eq [IntPtr]::Zero) { "checkbox not found"; exit 1 }
  $cur = [int][CB]::SendMessage($h, 0x00F0, [IntPtr]::Zero, [IntPtr]::Zero)   # BM_GETCHECK
  "checkbox '$([CB]::Text($h))' state=$cur"
  if ($State -ge 0 -and $cur -ne $State) { [CB]::PostMessage($h, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null; "toggled" }
  exit 0
}
$b = [CB]::GetDlgItem($p.MainWindowHandle, $Id)
"button '$([CB]::Text($b))'"
# WM_COMMAND(id, BN_CLICKED) to the dialog: works even when the window is not active, and is posted so page changes do not block
[CB]::PostMessage($p.MainWindowHandle, 0x0111, [IntPtr]$Id, $b) | Out-Null
