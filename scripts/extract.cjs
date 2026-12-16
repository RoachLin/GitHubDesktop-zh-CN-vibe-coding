'use strict'
// Only imports 3.7.2's paired string nodes. No foreign statements or URLs are copied.
const { sha, read, json, pretty, dict, collect, markers, protectedText } = require('../src/lib.cjs')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const dir = process.argv[2] || path.join(process.env.LOCALAPPDATA, 'GitHubDesktop/app-3.7.2/resources/app')
const backup = path.join(dir, '.zh-cn-backup')
const manifest = json(path.join(backup, 'backup-manifest.json'))
assert.equal(manifest.version, '3.7.2')
const result = {}
for (const file of ['main.js','renderer.js']) {
  const old = read(path.join(backup,file))
  const localized = read(path.join(dir,file))
  assert.equal(sha(old),manifest.files[file].originalSha256)
  assert.equal(sha(localized),manifest.files[file].translatedSha256)
  const map = json(path.join(dir,file+'.map'))
  const a = collect(old,map), b = collect(localized,map)
  if (file === 'renderer.js' && b.length === a.length + 5) {
    const i = a.findIndex(x => x.text === 'Responsible use of Copilot in GitHub Desktop') + 1
    assert(i > 0 && b[i+2].text.includes('汉化作者') && b[i+5].text === a[i].text)
    b.splice(i,5)
  }
  assert.equal(a.length,b.length)
  let kept = 0, rejected = 0
  for (const [i,r] of a.entries()) {
    const target = b[i].text
    if (r.text === target) continue
    if (protectedText(r) || !target || r.template !== b[i].template || markers(r.text) !== markers(target) ||
        /https?:\/\//.test(target) || (r.tag === 'copy' && !/[a-z]{2}/i.test(r.text))) {
      rejected++
      continue
    }
    const group = (result[r.file] ??= {})
    const table = (group[r.tag] ??= {})
    if (Object.hasOwn(table,r.text)) assert.equal(table[r.text],target,r.text)
    table[r.text] = target
    kept++
  }
  console.log(file, { kept, rejected })
}
fs.mkdirSync(path.dirname(dict('zh-CN')), {recursive:true})
fs.writeFileSync(dict('zh-CN'),pretty(result),{flag:'wx'})
