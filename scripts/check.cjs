'use strict'
// In-memory checks only. No application module is executed.
const assert = require('node:assert/strict')
const path = require('node:path')
const { json, read, dict, sha, editsFor, rewrite } = require('../src/lib.cjs')
const { translate,rules } = require('../src/translate.cjs')
const dir = process.argv[2] || path.join(__dirname,'../local/GitHubDesktopSetup-x64.exe')
const files = /\.(exe|nupkg)$/i.test(dir) ? require('../src/installer.cjs').resources(dir) : null
const resource = name => files ? files.get(name).toString('utf8') : read(path.join(dir,name))
const version = JSON.parse(resource('package.json')).version
assert.equal(version,'4.0.0')
const hashes = json(dict('originals'))[version]
const used = new Set()
for (const file of ['main.js','renderer.js','crash.js']) {
  const current = resource(file)
  const source = sha(current)===hashes[file].js ? current : read(path.join(dir,'.zh-cn-backup',file))
  const map = resource(file+'.map')
  assert.equal(sha(source),hashes[file].js)
  assert.equal(sha(map),hashes[file].map)
  const {output,hits,pending} = translate(source,JSON.parse(map),used)
  assert.deepEqual(pending,[],file+' 仍有待检查的文案')
  assert(hits>0)
  if (file==='main.js') assert(output.includes('文件(&F)'))
  if (file==='renderer.js') {
    assert(output.includes('选取提交…'))
    for (const label of ['工作树','个文件','正在检出分支','已有锁文件','没有可提交的更改','为每个账户单独设置提交身份','管理仓库…','确认主机','正在刷新仓库','单点登录','适用法律']) {
      assert(output.includes(label),label)
    }
    for (const label of ['Cherry-pick commit…','Checking for ability to rebase automatically…','Linked ${','No commit selected','Merge options','Commit name and email','Discard all changes…']) {
      assert(!output.includes(label),label)
    }
    for(const marker of ['Empty commit','Initial commit','Assisted commit recovery still needs attention','Receiving objects','remote: Compressing objects','Resolving deltas','Checking out files','Writing objects']) {
      assert.equal(output.split('"'+marker+'"').length,source.split('"'+marker+'"').length,marker)
    }
    assert.match(output,/选取 \$\{[^}]+\} 个提交…/)
    assert.match(output,/压缩合并 \$\{[^}]+\} 个提交…/)
    assert(!output.includes('汉化作者：'))
    if (version === '4.0.0') {
      assert(output.includes('为每个账户单独设置提交身份'))
      assert(output.includes('Copilot 会将选中的'))
      assert(output.includes('管理仓库…'))
      assert(output.includes('无法确认主机'))
    }
    for (const regex of [/case"Cherry-pick"/g,/case"Merge"/g,/\x60(?:Create|Update|Delete) \$\{[^}]+\}\x60/g,
      /[,{](?:className|accelerator|role|id):"[^"]+"/g]) {
      const original = source.match(regex)
      assert(original,regex.toString())
      assert.deepEqual(output.match(regex),original)
    }
  }
  console.log(file,hits,'OK')
}
const row = {text:'Open {0}',template:true,ranges:[[1,6],[10,10]]}
assert.throws(()=>editsFor(row,'打开'))
assert.throws(()=>editsFor(row,'打开 {1}'))
assert.equal(rewrite('\x60Open $'+'{a}\x60',editsFor(row,'打开 {0}')),'\x60打开 $'+'{a}\x60')
assert.deepEqual([...rules.keys()].filter(key=>!used.has(key)),[], '词典存在 4.0.0 未使用的规则')
console.log('匹配规则',used.size,'/',rules.size)
