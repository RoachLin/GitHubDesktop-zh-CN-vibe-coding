'use strict'
// Launch the actual packaged CMDs against an isolated LOCALAPPDATA. No installed files are used.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const { execFileSync, spawnSync } = require('node:child_process')
const { sha, json } = require('../src/lib.cjs')
const { resources } = require('../src/installer.cjs')
const { translate } = require('../src/translate.cjs')
const { userFiles } = require('../scripts/build-release.cjs')
const root = path.resolve(__dirname, '..')
const dist = path.join(root, 'dist')
const project = 'GitHubDesktop-zh-CN-vibe-coding'
const release = require('../package.json').version
const archive = path.resolve(process.argv[2] || path.join(dist, project+'-4.0.0-win-x64-v'+release+'.zip'))
const originals = resources(process.argv[3] || path.join(root, 'local/GitHubDesktopSetup-x64.exe'))
const hash = file => sha(fs.readFileSync(file))
assert.equal(fs.readFileSync(archive+'.sha256','utf8').trim(),hash(archive)+'  '+path.basename(archive))
const tmp = fs.mkdtempSync(path.join(dist,'离线 测试-'))
const system = path.join(process.env.SystemRoot, 'System32')
const ps = path.join(system, 'WindowsPowerShell/v1.0/powershell.exe')
const base = path.join(tmp, 'GitHubDesktop')
const dir = path.join(base, 'app-4.0.0/resources/app')
const backup = path.join(tmp,project,'backups/4.0.0')
const file = name => path.join(dir,name)
const names = ['main.js','renderer.js','crash.js']
const state = () => names.map(name => [hash(file(name)),fs.statSync(file(name)).mtimeMs])
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(path|localappdata)$/i.test(k)))
Object.assign(env,{ LOCALAPPDATA: tmp, PATH: system, GD_ZIP: archive, GD_TMP: tmp })
let folder = path.join(tmp,path.basename(archive,'.zip'))
function run(cmd, success = true) {
  const p = spawnSync(path.join(system,'cmd.exe'),['/d','/c',cmd+'.cmd'], {
    cwd:folder, env, input:'\r\n', timeout:30000
  })
  if (p.error) throw p.error
  assert.equal(p.status,success ? 0 : 1,cmd + '\n'+p.stdout.toString()+'\n'+p.stderr.toString())
}
function verifyOriginals() {
  for (const [name,bytes] of originals) assert.equal(hash(file(name)),sha(bytes),name)
}
try {
  execFileSync(ps, ['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($env:GD_ZIP,$env:GD_TMP)"], {env})
  const contents = fs.readdirSync(folder,{recursive:true}).filter(f=>fs.statSync(path.join(folder,f)).isFile())
  assert.deepEqual(contents.map(f=>f.replaceAll('\\','/')).sort(),[...userFiles].sort())
  for (const entry of contents) {
    const body = fs.readFileSync(path.join(folder,entry),'utf8')
    assert(!body.toLowerCase().includes(process.env.USERPROFILE.toLowerCase()),entry)
    if (entry.endsWith('.cmd')) assert(!/\bnode(?:\.exe)?\b/i.test(body))
  }
  fs.mkdirSync(dir,{recursive:true})
  for (const [name,bytes] of originals) fs.writeFileSync(file(name),bytes)
  run('检查状态')
  assert(!fs.existsSync(backup))
  run('一键汉化')
  for (const name of names) {
    assert.equal(hash(path.join(backup,name)),sha(originals.get(name)))
    const {output} = translate(originals.get(name).toString(), JSON.parse(originals.get(name+'.map')))
    assert.equal(hash(file(name)),sha(output))
  }
  const patched = state()
  run('一键汉化')
  assert.deepEqual(state(),patched)
  run('还原英文')
  verifyOriginals()
  console.log('ZIP: CMD / backup / translation / repeat / restore OK')

  // Move the extracted app and simulate an earlier matching Chinese installation.
  run('一键汉化')
  fs.renameSync(folder,path.join(tmp,'重新 解压'))
  folder = path.join(tmp,'重新 解压')
  fs.renameSync(backup, backup+'-old')
  run('还原英文')
  verifyOriginals()
  for (const name of names) assert.equal(hash(path.join(backup,name)),sha(originals.get(name)))
  console.log('ZIP: reverse dictionary without existing backup OK')

  const newer = path.join(base,'app-4.0.10/resources/app')
  fs.mkdirSync(newer,{recursive:true})
  fs.writeFileSync(path.join(newer,'package.json'),JSON.stringify({...JSON.parse(originals.get('package.json')),version:'4.0.10'}))
  run('一键汉化',false)
  verifyOriginals()
  fs.renameSync(path.join(base,'app-4.0.10'),path.join(base,'inactive'))
  for (const target of [file('crash.js'),file('renderer.js.map'),path.join(backup,'main.js'),path.join(folder,'data/zh-CN.json')]) {
    const old = fs.readFileSync(target)
    if (target.endsWith('.json')) {
      const payload = json(target)
      payload.files['crash.js'].edits[0][2] += 'x'
      fs.writeFileSync(target,JSON.stringify(payload))
    } else fs.appendFileSync(target,'!')
    const before = state()
    run('一键汉化',false)
    assert.deepEqual(state(),before)
    fs.writeFileSync(target,old)
  }
  verifyOriginals()
  console.log('ZIP: version, modified JS, map, backup and dictionary rejected OK')

  // Keep the second file readable but deny replacement to exercise rollback of the first.
  const locked = spawnSync(ps, ['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; $s=[IO.File]::Open($env:GD_LOCK,'Open','Read','Read'); " +
    "try { & $env:GD_CMD; exit $LASTEXITCODE } finally { $s.Dispose() }"], {
    cwd:folder, env:{...env,GD_LOCK:file('renderer.js'),GD_CMD:path.join(folder,'一键汉化.cmd')},
    input:'\r\n', timeout:30000
  })
  assert.equal(locked.status,1,locked.stdout.toString()+locked.stderr.toString())
  verifyOriginals()
  assert.deepEqual(fs.readdirSync(dir).sort(),[...originals.keys()].sort())
  console.log('ZIP: rollback after locked renderer OK')
} finally {
  fs.rmSync(tmp,{recursive:true,force:true})
}
