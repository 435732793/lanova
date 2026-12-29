# Local, non-identifying fields only. Read all processor groups on every request.
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$ErrorActionPreference = 'SilentlyContinue'
$os = Get-CimInstance Win32_OperatingSystem -Property Caption,Version,BuildNumber -OperationTimeoutSec 3
$cpu = Get-ItemProperty 'HKLM:\HARDWARE\DESCRIPTION\System\CentralProcessor\0' -Name ProcessorNameString
$computer = Get-CimInstance Win32_ComputerSystem -Property Model,TotalPhysicalMemory -OperationTimeoutSec 3
Add-Type -Name NativeCpu -Namespace Xinglian -MemberDefinition '[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern uint GetActiveProcessorCount(ushort group);'
$cores = [Xinglian.NativeCpu]::GetActiveProcessorCount(65535)
@{
  os = "$($os.Caption) $($os.Version)".Trim()
  systemBuild = $os.BuildNumber
  hardware = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
  processor = $cpu.ProcessorNameString
  model = $computer.Model
  memory = $computer.TotalPhysicalMemory
  cores = $cores
} | ConvertTo-Json -Compress
