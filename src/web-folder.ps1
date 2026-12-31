$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
$picker = New-Object System.Windows.Forms.FolderBrowserDialog
$picker.Description = 'Select a local project folder for Blitz Agent'
$picker.ShowNewFolderButton = $true
try {
  if ($picker.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    [Console]::WriteLine(($picker.SelectedPath | ConvertTo-Json -Compress))
  } else {
    [Console]::WriteLine('null')
  }
} finally {
  $picker.Dispose()
}
