'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { sha, read, json, pretty } = require('./lib.cjs')
const { translate, rules, rulesHash } = require('./translate.cjs')
const names = ['main.js','renderer.js','crash.js']
const usage = 'node desktop.cjs --status|--dry-run|--scan|--patch|--restore [--path "目录，指向 resources/app"]'
const hash = file => sha(fs.readFileSync(file))
function check(ok,message) { if (!ok) throw Error(message) }
function detect() {
  const root = path.join(process.env.LOCALAPPDATA,'GitHubDesktop')
  const versions = fs.readdirSync(root).filter(x=>/^app-\d+\.\d+\.\d+$/.test(x))
    .sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))
  check(versions.length,'未找到 Windows 稳定版，请指定 --path')
  return path.join(root,versions[0],'resources/app')
}
function cachedBaseline(version) {
  const packages = path.join(process.env.LOCALAPPDATA,'GitHubDesktop/packages')
  const archive = ['-x64',''].map(suffix=>path.join(packages,'GitHubDesktop-'+version+suffix+'-full.nupkg'))
    .find(file=>fs.existsSync(file))
  if (!archive) return null
  const powershell = path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe')
  return JSON.parse(execFileSync(powershell,['-NoProfile','-NonInteractive','-File',
    path.join(__dirname,'package-hashes.ps1'),'-Package',archive],{encoding:'utf8'}))
}
function ensureClosed() {
  if (process.platform !== 'win32') return
  const tasklist = path.join(process.env.SystemRoot,'System32','tasklist.exe')
  const processes = execFileSync(tasklist,['/FI','IMAGENAME eq GitHubDesktop.exe','/FO','CSV','/NH'])
  check(!/GitHubDesktop\.exe/i.test(processes.toString()),'请手动退出 GitHub Desktop 后重试。')
}
function commit(dir, changes) {
  const todo = [], done = []
  try {
    for (const [name, item] of changes) {
      const dest = path.join(dir,name)
      const tmp = dest + '.zh-' + require('node:crypto').randomUUID()
      fs.writeFileSync(tmp,item.after,{flag:'wx'})
      todo.push({dest,tmp,...item})
      check(hash(tmp)===sha(item.after),'临时文件校验失败')
    }
    for (const item of todo) {
      check(hash(item.dest)===sha(item.before),'检测到并发修改，已停止')
      fs.renameSync(item.tmp,item.dest)
      done.push(item)
      check(hash(item.dest)===sha(item.after),'写入校验失败')
    }
  } catch (e) {
    for (const item of done.reverse()) {
      try {
        if (hash(item.dest)===sha(item.after)) {
          fs.writeFileSync(item.tmp,item.before,{flag:'wx'})
          fs.renameSync(item.tmp,item.dest)
        } else console.error('文件已再次变化，请检查：',item.dest)
      } catch (err) { console.error('恢复失败，请使用备份：',item.dest,err.message) }
    }
    throw e
  } finally {
    for (const item of todo) if (fs.existsSync(item.tmp)) fs.unlinkSync(item.tmp)
  }
}
function run(args) {
  const [mode,flag,folder] = args
  check(['--status','--scan','--dry-run','--patch','--restore'].includes(mode) &&
    (args.length===1 || (args.length===3 && flag==='--path' && folder)),usage)
  const dir = fs.realpathSync(folder || detect())
  const pkg = json(path.join(dir,'package.json'))
  const version = pkg.version
  check(pkg.name==='desktop' && pkg.productName==='GitHub Desktop' && /^\d+\.\d+\.\d+$/.test(version),'目标不是支持的 GitHub Desktop 稳定版目录')
  console.log('GitHub Desktop', version, dir)
  const backup = path.join(__dirname,'../backups',version+'-'+sha(dir).slice(0,16))
  const manifest = path.join(backup,'manifest.json')
  const saved = fs.existsSync(manifest) ? json(manifest) : null
  const legacy = path.join(dir,'.zh-cn-backup')
  const other = fs.existsSync(legacy)
  const legacyInfo = other ? json(path.join(legacy,'backup-manifest.json')) : null
  const write = mode==='--patch' || mode==='--restore'
  if (write) {
    check(!other,'已有第三方备份，请保留现状，使用干净的官方版本。')
    const sample = path.join(__dirname,'../samples',version)
    if (dir !== sample || fs.existsSync(path.join(dir,'../../GitHubDesktop.exe'))) ensureClosed()
  }
  if (saved) check(saved.version===version && saved.dir===dir,'备份目录不匹配')
  if (mode==='--restore') check(saved,'没有本工具的备份')
  const changes = new Map(), files = {}, used = new Set(), pending = [], preserved = []
  const originals = new Map()
  for (const name of names) {
    const target = path.join(dir,name)
    check(fs.lstatSync(target).isFile(),'文件异常：'+target)
    const current = read(target), digest = sha(current)
    check(hash(target)===digest,'文件编码异常：'+name)
    const metadata = saved?.files[name] || legacyInfo?.files[name]
    const orig = metadata ? read(path.join(saved ? backup : legacy,name)) : current
    if (saved) check(metadata,'备份记录不完整')
    if (metadata) {
      check(sha(orig)===metadata.originalSha256,'备份校验失败：'+name)
      check(digest===metadata.originalSha256 || digest===metadata.translatedSha256 ||
        digest===metadata.previousSha256,'当前文件存在未知修改：'+name)
    }
    const state = digest!==sha(orig) ? (saved ? '本工具已汉化' : '有旧版汉化') :
      (metadata ? '与备份一致' : '未建档')
    if (mode==='--status') { console.log(name,state); continue }
    if (mode==='--restore') {
      if (orig!==current) changes.set(name,{before:current,after:orig})
      continue
    }
    const mapFile = target+'.map'
    const map = json(mapFile)
    check(map.file===name && map.sources.some(x=>x.includes('/app/src/')),'Source Map 不匹配：'+name)
    if (saved) check(hash(mapFile)===metadata.mapSha256,'Source Map 已变化：'+name)
    const result = translate(orig,map,used)
    console.log(name,state,'匹配',result.hits,'处，待检查',result.pending.length,'保留原文',result.preserved.length)
    pending.push(...result.pending.map(x=>({bundle:name,...x})))
    preserved.push(...result.preserved.map(x=>({bundle:name,...x})))
    files[name] = { originalSha256:sha(orig), translatedSha256:sha(result.output),
      previousSha256:digest, mapSha256:hash(mapFile), hits:result.hits }
    originals.set(name,orig)
    if (current!==result.output) changes.set(name,{before:current,after:result.output})
  }
  if (mode==='--status') return
  if (mode==='--restore') {
    commit(dir,changes)
    console.log('已恢复，改动文件数', changes.size)
    return
  }
  console.log('命中的专用规则',used.size,'/',rules.size)
  if (mode==='--scan') {
    const file = path.join(__dirname,'../reports',version+'-scan.json')
    fs.mkdirSync(path.dirname(file),{recursive:true})
    fs.writeFileSync(file,pretty({version,rulesHash,files,pending,preserved,
      unused:[...rules.keys()].filter(k=>!used.has(k)).map(k=>JSON.parse(k))}))
    console.log(file)
    return
  }
  if (!write) { console.log('仅预演，未写入文件。'); return }
  if (!changes.size) { console.log('无需重复汉化。'); return }
  check(files['main.js'].hits>=20 && files['renderer.js'].hits>=300,'匹配量太低，已停止。请先检查新版结构。')
  if (!saved) {
    const baseline = path.join(__dirname,'../dictionary','originals.json')
    const known = (fs.existsSync(baseline) ? json(baseline)[version] : null) ?? cachedBaseline(version)
    check(known && names.every(n=>known[n]?.js===files[n].originalSha256 && known[n]?.map===files[n].mapSha256),
      '未找到对应的完整包或文件校验不符，已停止。请核对官方完整包。')
    fs.mkdirSync(backup,{recursive:true})
    for (const [name,source] of originals) {
      const file=path.join(backup,name)
      if (!fs.existsSync(file)) fs.writeFileSync(file,source,{flag:'wx'})
      check(hash(file)===sha(source),'备份失败：'+name)
    }
  }
  const temp = manifest+'.'+require('node:crypto').randomUUID()
  fs.writeFileSync(temp,pretty({version,dir,rulesHash,files}),{flag:'wx'})
  fs.renameSync(temp,manifest)
  commit(dir,changes)
  console.log('已汉化，改动文件数', changes.size,'备份',backup)
}
if (require.main === module) {
  try { run(process.argv.slice(2)) } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
module.exports = { run }
