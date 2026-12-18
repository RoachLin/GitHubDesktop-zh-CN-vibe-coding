#requires -Version 5.1
param([Parameter(Mandatory)][ValidateSet('Patch','Restore','Status')][string]$Mode)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$utf8 = [Text.UTF8Encoding]::new($false, $true)
$names = 'main.js', 'renderer.js', 'crash.js'

function Read-Document([string]$Path) {
    return [IO.File]::ReadAllText($Path, $utf8) | ConvertFrom-Json
}

function Get-Digest([string]$Path) {
    $stream = [IO.File]::OpenRead($Path)
    $hash = [Security.Cryptography.SHA256]::Create()
    try {
        return [BitConverter]::ToString($hash.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
    } finally { $stream.Dispose(); $hash.Dispose() }
}

function Get-TextDigest([string]$Text) {
    $hash = [Security.Cryptography.SHA256]::Create()
    try {
        return [BitConverter]::ToString($hash.ComputeHash($utf8.GetBytes($Text))).Replace('-', '').ToLowerInvariant()
    } finally { $hash.Dispose() }
}

# JavaScript and .NET strings both use UTF-16 offsets. Keep all untouched text verbatim.
function Convert-Bundle([string]$Text, $Rules, [bool]$Reverse) {
    $buffer = [Text.StringBuilder]::new($Text.Length)
    $cursor = 0
    $shift = 0
    foreach ($edit in $Rules.edits) {
        $offset = [int]$edit[0]
        $before = [string]$edit[1]
        $after = [string]$edit[2]
        if ($Reverse) {
            $offset += $shift
            $shift += $after.Length - $before.Length
            $before, $after = $after, $before
        }
        if ($offset -lt $cursor -or $Text.Substring($offset, $before.Length) -cne $before) {
            throw "词典位置不匹配 ($offset)。"
        }
        [void]$buffer.Append($Text, $cursor, ($offset - $cursor))
        [void]$buffer.Append($after)
        $cursor = $offset + $before.Length
    }
    return $buffer.Append($Text, $cursor, ($Text.Length - $cursor)).ToString()
}

function Assert-Closed {
    if ([IO.File]::Exists((Join-Path $app.FullName 'GitHubDesktop.exe')) -and
        [Diagnostics.Process]::GetProcessesByName('GitHubDesktop').Length -gt 0) {
        throw '请完全退出 GitHub Desktop 后再试。'
    }
}

function Save-Original($Item) {
    if (![IO.File]::Exists($Item.Backup)) {
        $temp = $Item.Backup + '.' + [guid]::NewGuid()
        try {
            [IO.File]::WriteAllText($temp, $Item.English, $utf8)
            if ((Get-Digest $temp) -ne $Item.Original) { throw '英文备份写入校验失败。' }
            [IO.File]::Move($temp, $Item.Backup)
        } finally { [IO.File]::Delete($temp) }
    }
    if ((Get-Digest $Item.Backup) -ne $Item.Original) { throw "英文备份损坏，请检查 $($Item.Backup)" }
}

function Set-Bundles($Items) {
    $done = [Collections.Stack]::new()
    try {
        foreach ($item in $Items) {
            [IO.File]::WriteAllText($item.Temp, $item.Output, $utf8)
            if ((Get-Digest $item.Temp) -ne $item.Target) { throw '临时文件校验失败。' }
        }
        Assert-Closed
        foreach ($item in $Items) {
            if ((Get-Digest $item.Path) -ne $item.Current) { throw '检测到并发修改，操作已停止。' }
            [IO.File]::Replace($item.Temp, $item.Path, $item.Rollback)
            $done.Push($item)
            if ((Get-Digest $item.Path) -ne $item.Target) { throw '写入校验失败。' }
        }
    } catch {
        $failure = $_
        foreach ($item in $done) {
            try {
                if ((Get-Digest $item.Path) -ne $item.Target) { throw '文件再次变化' }
                [IO.File]::Replace($item.Rollback, $item.Path, $item.Temp)
            } catch { Write-Warning "自动回滚失败，保留原文件 $($item.Rollback)" }
        }
        throw $failure
    } finally {
        foreach ($item in $Items) { [IO.File]::Delete($item.Temp) }
    }
    foreach ($item in $done) { [IO.File]::Delete($item.Rollback) }
}

try {
    $data = Read-Document (Join-Path $PSScriptRoot 'zh-CN.json')
    $root = Join-Path $env:LOCALAPPDATA 'GitHubDesktop'
    if (![IO.Directory]::Exists($root)) { throw '未找到当前用户的 GitHub Desktop 安装目录。' }
    $app = Get-ChildItem -LiteralPath $root -Directory |
        Where-Object { $_.Name -match '^app-\d+\.\d+\.\d+$' } |
        Sort-Object { [version]$_.Name.Substring(4) } -Descending | Select-Object -First 1
    if (!$app) { throw '未找到 GitHub Desktop 稳定版。' }
    $dir = Join-Path $app.FullName 'resources\app'
    $pkg = Read-Document (Join-Path $dir 'package.json')
    if ($pkg.name -ne 'desktop' -or $pkg.productName -ne 'GitHub Desktop' -or
        $pkg.version -ne $app.Name.Substring(4)) { throw '安装目录与版本信息不匹配。' }
    Write-Host "GitHub Desktop $($pkg.version)    $dir"
    if ($pkg.version -ne $data.version) { throw "本包仅适用于 $($data.version)，请下载与已安装版本匹配的汉化包。" }
    if (Test-Path -LiteralPath (Join-Path $dir '.zh-cn-backup')) { throw '发现其他汉化工具的备份，请先用原工具还原。' }
    $backup = Join-Path $env:LOCALAPPDATA "GitHubDesktop-zh-CN-vibe-coding\backups\$($pkg.version)"
    if ($Mode -ne 'Status') { Assert-Closed }
    $items = @()
    foreach ($name in $names) {
        $path = Join-Path $dir $name
        $rules = $data.files.$name
        $saved = Join-Path $backup $name
        if ((Get-Item -LiteralPath $path).Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw "文件为链接，已停止操作 $name"
        }
        $current = Get-Digest $path
        $zh = $current -eq $rules.translated
        $previous = $name -eq 'renderer.js' -and $null -ne $rules.PSObject.Properties['previous'] -and
            $current -eq $rules.previous.translated
        if (!$zh -and !$previous -and $current -ne $rules.original) { throw "$name 校验失败，文件已被其他程序修改或不适用。" }
        if ($Mode -eq 'Patch' -and (Get-Digest "$path.map") -ne $rules.map) { throw "$name.map 校验失败。" }
        if ([IO.File]::Exists($saved) -and (Get-Digest $saved) -ne $rules.original) { throw "备份校验失败 $saved" }
        $state = if ($previous) { '旧版汉化，可直接升级' } elseif ($zh) { '已汉化' } else { '英文原版' }
        Write-Host "$name    $state"
        if ($Mode -eq 'Status') { continue }

        # A matching earlier installation may already be translated without a local backup.
        $english = if ([IO.File]::Exists($saved)) {
            [IO.File]::ReadAllText($saved, $utf8)
        } elseif ($zh -or $previous) {
            $reverse = $rules
            if ($previous) {
                # Both editions use offsets in the same verified English bundle.
                $old = $rules.previous
                $shared = foreach ($edit in $rules.edits) {
                    if ($edit[0] -notin $old.newOnly) { ,$edit }
                }
                $reverse = @{ edits = ($shared + $old.edits) | Sort-Object { [int]$_[0] } }
            }
            Convert-Bundle ([IO.File]::ReadAllText($path, $utf8)) $reverse $true
        } else { [IO.File]::ReadAllText($path, $utf8) }
        if ((Get-TextDigest $english) -ne $rules.original) { throw "$name 英文原文校验失败。" }
        $output = $english
        $target = $rules.original
        if ($Mode -eq 'Patch') {
            $target = $rules.translated
            $output = Convert-Bundle $english $rules $false
            if ((Get-TextDigest $output) -ne $target) { throw "$name 汉化结果校验失败。" }
        }
        $temp = $path + '.zh-' + [guid]::NewGuid()
        $items += [pscustomobject]@{
            Path=$path; Backup=$saved; Original=$rules.original; English=$english
            Current=$current; Target=$target; Output=$output; Temp=$temp; Rollback="$temp.original"
        }
    }
    Write-Host "英文备份目录    $backup"
    if ($Mode -eq 'Status') { exit 0 }
    $changes = @($items | Where-Object { $_.Target -ne $_.Current })
    if (!$changes.Count -and $Mode -eq 'Restore') { Write-Host '当前已是英文原版。'; exit 0 }
    [void][IO.Directory]::CreateDirectory($backup)
    foreach ($item in $items) { Save-Original $item }
    if (!$changes.Count) { Write-Host '无需重复汉化。'; exit 0 }
    Set-Bundles $changes
    if ($Mode -eq 'Patch') { Write-Host '汉化完成，请重新打开 GitHub Desktop。' }
    else { Write-Host '已还原英文，原始备份已保留。' }
} catch {
    Write-Host "操作失败    $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
