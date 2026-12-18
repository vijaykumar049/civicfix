Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' } | ForEach-Object {
  Write-Output ($_.ProcessId.ToString() + ' ' + $_.CommandLine)
}
Get-NetTCPConnection -State Listen -LocalPort 5000,5173 -ErrorAction SilentlyContinue |
  Select-Object LocalPort, OwningProcess | Format-Table -AutoSize
