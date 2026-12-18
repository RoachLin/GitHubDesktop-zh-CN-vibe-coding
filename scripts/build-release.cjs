'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { sha, json, read, dict } = require('../src/lib.cjs')
const { resources, defaultInstaller } = require('../src/installer.cjs')
const { translate, rules } = require('../src/translate.cjs')
const root = path.resolve(__dirname, '..')
const dist = path.join(root, 'dist')
const project = 'GitHubDesktop-zh-CN-vibe-coding'
const release = require('../package.json').version
const ps = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
const commands = { '一键汉化.cmd': 'Patch', '还原英文.cmd': 'Restore', '检查状态.cmd': 'Status' }
const userFiles = [...Object.keys(commands), '使用说明.txt', 'LICENSE', 'THIRD-PARTY-NOTICES.md',
  'data/patch.ps1', 'data/zh-CN.json']
// Explicit list: never archive the working tree, installers or user backups.
const sourceFiles = ['README.md', 'LICENSE', 'THIRD-PARTY-NOTICES.md', '.gitignore', '.gitattributes',
  'package.json', 'docs/RELEASING.md', 'release/patch.ps1', 'release/使用说明.txt',
  ...Object.keys(commands), '扫描待翻译文本.cmd', '预演汉化.cmd', '生成汉化包.cmd',
  'src/desktop.cjs', 'src/display.cjs', 'src/installer.cjs', 'src/lib.cjs', 'src/package-hashes.ps1', 'src/translate.cjs',
  'dictionary/zh-CN.json', 'dictionary/glossary.json', 'dictionary/originals.json', 'dictionary/previous.json',
  'scripts/build-release.cjs', 'scripts/check.cjs', 'scripts/extract.cjs', 'scripts/zip.ps1', 'tests/release.cjs']

function zip(base, prefix, files, dest) {
  const temp = path.join(base, 'archive.zip')
  // Pass file names as data to PowerShell, including UTF-8 paths on non-Chinese Windows.
  const script = path.join(root, 'scripts/zip.ps1')
  const cmd = '& $env:GD_ZIP_SCRIPT -Archive $env:GD_ARCHIVE -Base $env:GD_BASE -Prefix $env:GD_PREFIX -Files ($env:GD_NAMES | ConvertFrom-Json)'
  execFileSync(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-Command', cmd], {
    env: { ...process.env, GD_ZIP_SCRIPT: script, GD_ARCHIVE: temp, GD_BASE: base,
      GD_PREFIX: prefix, GD_NAMES: JSON.stringify(files) }, stdio: 'inherit',
  })
  fs.renameSync(temp, dest)
}

function build(input) {
  execFileSync(process.execPath, [path.join(__dirname, 'check.cjs'), input], {stdio:'inherit'})
  const originals = resources(input)
  const version = JSON.parse(originals.get('package.json')).version
  const baseline = json(dict('originals'))[version]
  const used = new Set()
  const files = {}
  for (const name of ['main.js','renderer.js','crash.js']) {
    const text = originals.get(name).toString('utf8')
    const map = JSON.parse(originals.get(name + '.map'))
    const { output, edits, pending, hits } = translate(text, map, used)
    assert.deepEqual(pending, [])
    assert(hits > 0)
    files[name] = {
      original: baseline[name].js, map: baseline[name].map, translated: sha(output),
      edits: edits.map(({start, end, value}) => [start, text.slice(start, end), value])
        .filter(([, before, after]) => before !== after)
    }
  }
  assert.equal(used.size, rules.size)
  if (version === '4.0.0') files['renderer.js'].previous = json(dict('previous'))
  const name = project + '-' + version + '-win-x64-v' + release
  fs.mkdirSync(dist, {recursive:true})
  const stage = fs.mkdtempSync(path.join(dist, 'stage-'))
  try {
    fs.mkdirSync(path.join(stage, 'data'))
    const write = (file, content) => fs.writeFileSync(path.join(stage, file), content)
    const windows = s => s.replace(/\r?\n/g, '\r\n')
    for (const [file, mode] of Object.entries(commands)) {
      write(file, [
        '@echo off', 'setlocal DisableDelayedExpansion',
        '"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0data\\patch.ps1" -Mode ' + mode,
        'set "result=%errorlevel%"', 'pause', 'exit /b %result%', ''
      ].join('\r\n'))
    }
    for (const file of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) write(file,windows(read(path.join(root,file))))
    for (const file of ['patch.ps1','使用说明.txt']) {
      const body = read(path.join(root, 'release', file)).replace(/^\uFEFF/, '')
      if (file === 'patch.ps1') write('data/'+file, '\uFEFF' + windows(body))
      else write(file, windows(body.replaceAll('{{version}}',version)))
    }
    write('data/zh-CN.json', JSON.stringify({version, release, files})+'\r\n')
    const archive = path.join(stage, name+'.zip')
    zip(stage, name, userFiles, archive)
    fs.writeFileSync(archive+'.sha256', sha(fs.readFileSync(archive))+'  '+path.basename(archive)+'\n')
    // Stage a clean standalone project for maintainers working inside the upstream checkout.
    const source = path.join(stage, 'source')
    for (const file of sourceFiles) {
      fs.mkdirSync(path.dirname(path.join(source, file)), {recursive:true})
      fs.copyFileSync(path.join(root, file), path.join(source, file))
    }
    const snapshot = path.join(stage, project+'-source-v'+release+'.zip')
    zip(source, project, sourceFiles, snapshot)
    execFileSync(process.execPath, [path.join(root, 'tests/release.cjs'), archive, input], {stdio:'inherit'})
    for (const file of [snapshot, archive+'.sha256', archive]) {
      const dest = path.join(dist, path.basename(file))
      fs.renameSync(file, dest)
      console.log(dest)
    }
  } finally {
    fs.rmSync(stage, {recursive:true, force:true})
  }
}
if (require.main === module) build(path.resolve(process.argv[2] || defaultInstaller))
module.exports = { userFiles, sourceFiles }
