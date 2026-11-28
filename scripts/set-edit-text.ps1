# Test helper: sets the text of the first Edit control in a process's window
# (e.g. the NSIS directory field). Usage: set-edit-text.ps1 -ProcessName <name> -Text <text>
param([string]$ProcessName, [string]$Text)
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class SE {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, int msg, IntPtr w, string l);
  public static IntPtr FindEdit(IntPtr parent) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(parent, (h, l) => { var sb = new StringBuilder(64); GetClassName(h, sb, 64); if (sb.ToString() == "Edit") { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
}
"@
$p = Get-Process $ProcessName | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
$edit = [SE]::FindEdit($p.MainWindowHandle)
if ($edit -eq [IntPtr]::Zero) { "edit control not found"; exit 1 }
[SE]::SendMessage($edit, 0x000C, [IntPtr]::Zero, $Text) | Out-Null
"set"
