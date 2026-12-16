param([Parameter(Mandatory)][string]$Package)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead($Package)
try {
    $hashes = @{}
    foreach ($name in 'main.js', 'renderer.js', 'crash.js') {
        $pair = @{}
        foreach ($suffix in '', '.map') {
            $entry = $zip.GetEntry("lib/net45/resources/app/$name$suffix")
            if ($null -eq $entry -or $entry.Length -gt 100MB) { throw "Invalid package entry: $name$suffix" }
            $stream = $entry.Open()
            try {
                $key = if ($suffix) { 'map' } else { 'js' }
                $pair[$key] = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash.ToLowerInvariant()
            } finally { $stream.Dispose() }
        }
        $hashes[$name] = $pair
    }
    $hashes | ConvertTo-Json -Compress
} finally { $zip.Dispose() }
