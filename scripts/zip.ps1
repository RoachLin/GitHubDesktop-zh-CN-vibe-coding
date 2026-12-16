param([string]$Archive, [string]$Base, [string]$Prefix, [string[]]$Files)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::Open($Archive, 'Create', [Text.Encoding]::UTF8)
try {
    foreach ($name in $Files) {
        $entry = $zip.CreateEntry("$Prefix/$name", 'Optimal')
        $entry.LastWriteTime = [DateTimeOffset]::new(2026, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
        $stream = $entry.Open()
        try {
            $bytes = [IO.File]::ReadAllBytes((Join-Path $Base $name))
            $stream.Write($bytes, 0, $bytes.Length)
        } finally { $stream.Dispose() }
    }
} finally { $zip.Dispose() }
