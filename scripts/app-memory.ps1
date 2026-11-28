# Prints the total working set (MB) of markdown-editor.exe and all its descendant
# processes (WebView2 browser, renderer, GPU, utility processes).
$all = Get-CimInstance Win32_Process
$root = ($all | Where-Object Name -eq 'markdown-editor.exe' | Select-Object -First 1).ProcessId
if (-not $root) { "0"; exit }
$ids = @($root)
do {
  $n = $ids.Count
  $ids = @($ids + ($all | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object ProcessId) | Select-Object -Unique)
} while ($ids.Count -ne $n)
[math]::Round((($all | Where-Object { $ids -contains $_.ProcessId } | Measure-Object WorkingSetSize -Sum).Sum / 1MB))
