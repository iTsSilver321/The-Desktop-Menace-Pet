param(
    [int]$Pixels = 50
)

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;

public class WinAPI {
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    public static extern IntPtr GetWindowThreadProcessId(IntPtr hWnd, out uint ProcessId);

    [DllImport("user32.dll")]
    public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);

    [DllImport("user32.dll")]
    public static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    public static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll", CharSet = CharSet.Auto)]
    public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    public const uint GW_HWNDNEXT = 2;
}
"@

# Helper function to get window title
function Get-WindowTitle($hwnd) {
    if ($hwnd -eq [IntPtr]::Zero) { return "" }
    $len = [WinAPI]::GetWindowTextLength($hwnd)
    if ($len -eq 0) { return "" }
    $sb = New-Object System.Text.StringBuilder ($len + 1)
    [WinAPI]::GetWindowText($hwnd, $sb, $sb.Capacity) | Out-Null
    return $sb.ToString()
}

$targetHwnd = [WinAPI]::GetForegroundWindow()

# Ensure we don't nudge the desktop itself or the Menace app
$title = Get-WindowTitle $targetHwnd
if ($title -eq "Program Manager" -or $title -eq "The Menace" -or $title -match "electron") {
    # It's an invalid target. Let's find the next visible window in the z-order
    $targetHwnd = [WinAPI]::GetWindow($targetHwnd, [WinAPI]::GW_HWNDNEXT)
    while ($targetHwnd -ne [IntPtr]::Zero) {
        if ([WinAPI]::IsWindowVisible($targetHwnd)) {
            $title = Get-WindowTitle $targetHwnd
            if ($title -ne "Program Manager" -and $title -ne "") {
                break
            }
        }
        $targetHwnd = [WinAPI]::GetWindow($targetHwnd, [WinAPI]::GW_HWNDNEXT)
    }
}

if ($targetHwnd -ne [IntPtr]::Zero) {
    $rect = New-Object WinAPI+RECT
    [WinAPI]::GetWindowRect($targetHwnd, [ref]$rect) | Out-Null
    
    $w = $rect.Right - $rect.Left
    $h = $rect.Bottom - $rect.Top
    $newX = $rect.Left - $Pixels
    
    [WinAPI]::MoveWindow($targetHwnd, $newX, $rect.Top, $w, $h, $true) | Out-Null
    Write-Output "Nudged window: $title"
} else {
    Write-Output "No valid window to nudge."
}
