param (
  [string]$Text
)

# Load the Windows Forms assembly which contains SendKeys
Add-Type -AssemblyName System.Windows.Forms

# Yield briefly so any focused window can process it
Start-Sleep -Milliseconds 50

# Send the raw string
[System.Windows.Forms.SendKeys]::SendWait($Text)
