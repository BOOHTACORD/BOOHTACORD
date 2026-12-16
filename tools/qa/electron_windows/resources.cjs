const { execFile } = require('node:child_process');
const os = require('node:os');

function powershell(script) {
  return new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive',
    '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
  { windowsHide: true, timeout: 10000, encoding: 'utf8' }, (error, stdout) => {
    if (error) reject(new Error('Owned process observation failed'));
    else { try { resolve(JSON.parse(stdout.trim() || 'null')); } catch { reject(new Error('Invalid process observation')); } }
  }));
}

async function findProcess(executable) {
  const expected = executable.replaceAll('\\', '/').replaceAll("'", "''");
  return powershell(`$p=Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.Replace('\\','/') -eq '${expected}' }; @($p | ForEach-Object { $_.ProcessId }) | ConvertTo-Json -Compress`);
}

async function snapshot(pid) {
  if (!Number.isInteger(pid) || pid <= 0) throw new Error('Owned process ID required');
  return powershell(`$all=@(Get-CimInstance Win32_Process);$ids=@(${pid});do{$next=@($all|Where-Object{$_.ParentProcessId -in $ids -and $_.ProcessId -notin $ids}|ForEach-Object{$_.ProcessId});$ids+=$next}while($next.Count -gt 0);@($all|Where-Object{$_.ProcessId -in $ids}|ForEach-Object{@{pid=$_.ProcessId;start=[string]$_.CreationDate;working=[double]$_.WorkingSetSize;private=[double]$_.PrivatePageCount;cpu100ns=[double]$_.KernelModeTime+[double]$_.UserModeTime}})|ConvertTo-Json -Compress`);
}

async function controlOwnedWindow(pid, executable, minimized) {
  if (!Number.isInteger(pid) || pid <= 0) throw new Error('Owned process ID required');
  const expected = executable.replaceAll('\\', '/').replaceAll("'", "''");
  return powershell(`$p=Get-Process -Id ${pid} -ErrorAction Stop;if($p.Path.Replace('\\','/') -ne '${expected}' -or $p.MainWindowHandle -eq 0){throw 'Owned window required'};Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class Issue880Window{[DllImport("user32.dll")]public static extern bool ShowWindowAsync(IntPtr h,int n);[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);}';[Issue880Window]::ShowWindowAsync($p.MainWindowHandle,${minimized ? 6 : 9})|Out-Null;Start-Sleep -Milliseconds 200;([Issue880Window]::IsIconic($p.MainWindowHandle) -eq $${minimized ? 'true' : 'false'})|ConvertTo-Json -Compress`);
}

const minimizeOwned = (pid, executable) => controlOwnedWindow(pid, executable, true);
const restoreOwned = (pid, executable) => controlOwnedWindow(pid, executable, false);

function resourceDelta(before, after, seconds, processors) {
  if (!(seconds > 0) || !(processors > 0)) throw new Error('Measured interval and CPUs required');
  const rows = Array.isArray(after) ? after : [after];
  const initial = new Map((Array.isArray(before) ? before : [before]).filter(Boolean).map(row => [row.pid, row]));
  let cpu = 0, working = 0, privateBytes = 0;
  for (const row of rows.filter(Boolean)) {
    const previous = initial.get(row.pid);
    if (previous && previous.start === row.start) cpu += Math.max(0, row.cpu100ns - previous.cpu100ns);
    working += row.working; privateBytes += row.private;
  }
  return { seconds, cpu_percent_normalized: cpu / 1e7 / seconds / processors * 100,
    working_set_mib_sum: working / 1048576, private_mib_sum: privateBytes / 1048576,
    processes: rows.filter(Boolean).length, logical_processors: processors };
}

async function sample(pid, duration = 30) {
  const began = Date.now(), initial = await snapshot(pid), rows = [];
  while (Date.now() - began < duration * 1000) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    rows.push(resourceDelta(initial, await snapshot(pid), (Date.now() - began) / 1000, os.cpus().length));
  }
  return { status: 'OBSERVED', method: 'Win32_Process process tree; CPU delta normalized by logical CPUs',
    shared_pages_may_be_counted_more_than_once: true, samples: rows };
}

module.exports = { findProcess, snapshot, resourceDelta, sample, minimizeOwned, restoreOwned };
