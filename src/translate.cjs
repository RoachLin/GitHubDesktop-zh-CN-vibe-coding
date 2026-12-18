'use strict'
const { json, dict, collect, markers, protectedText, editsFor, rewrite, sha, pretty } = require('./lib.cjs')
const { displayEdits } = require('./display.cjs')
const translations = json(dict('zh-CN'))
const glossary = json(dict('glossary'))
const terms = new Map(Object.entries(glossary).map(([a,b])=>[a.toLowerCase(),b]))
const rulesHash = sha(pretty([translations,glossary,3]))
const keyFor = (file, tag, text) => JSON.stringify([file,tag,text])
const rules = new Map()
for (const [file,groups] of Object.entries(translations)) {
  for (const [tag,entries] of Object.entries(groups)) {
    for (const [source,target] of Object.entries(entries)) {
      const suffix = tag==='fragment' && source==='s' && target===''
      if ((!target && !suffix) || markers(source)!==markers(target)) throw Error('词典参数有误：'+source)
      if (file.startsWith('main-process/menu/')) {
        const keys = s => (s.match(/&[a-z]/ig)||[]).join().toLowerCase()
        if (keys(source)!==keys(target)) throw Error('访问键有误：'+source)
      }
      rules.set(keyFor(file,tag,source),target)
    }
  }
}
// Report deliberately preserved strings separately from new English UI.
function keepReason({ file, text }) {
  if (file === 'lib/source-map-support.ts' && /^(null|undefined|function \{0\}|anonymous function)$/.test(text)) return '异常堆栈诊断值'
  if (/^lib\/progress\/(checkout|clone|fetch|pull|push)\.ts$/.test(file) &&
      /^(remote: )?(Checking out files|Compressing objects|Receiving objects|Resolving deltas|Writing objects)$/.test(text)) return 'Git 输出匹配值'
  if ((file === 'lib/assisted-commit/execution.ts' && text === 'Empty commit') ||
      (file === 'ui/add-repository/create-repository.tsx' && text === 'Initial commit')) return '写入仓库的提交信息'
  if (['main','master','README.md','/path/to/repository','your-email@example.com','hubot/cool-repo','support@github.com',':tada:',':sob:'].includes(text)) return '分支、文件、地址、示例或表情代码'
  if (['Git','GitHub','GitHub.com','GitHub Enterprise','GitHub Desktop','Git Credential Manager','Git LFS','Atom','Arm64','Copilot','Azure','Anthropic','GPT-4o','gpt-4o','llama3','URL',' Enterprise'].includes(text)) return '专有名称或缩写'
  return null
}
function translate(source,map,used = new Set()) {
  const edits = [], pending = new Map()
  let hits = 0, glossaryHits = 0
  const display = map.file === 'renderer.js' ? displayEdits(source,translations) : null
  for (const row of collect(source,map,display?.inspect)) {
    if (protectedText(row)) continue
    const {file,tag,text,line} = row
    // Shared identifiers stay unchanged even when they look like English UI.
    if (tag === 'copy' && rules.has(keyFor(file,'display',text))) continue
    const key = keyFor(file,tag,text)
    const ui = tag === 'jsx' || tag.startsWith('prop:')
    const direct = rules.get(key)
    const term = terms.get(text.toLowerCase())
    const fallback = ui && /^(ui|crash|main-process\/menu)\//.test(file) ? term : undefined
    const value = direct ?? fallback
    if (value === undefined) {
      if ((ui || ['fragment','dialog-error','git-message'].includes(tag) || (tag === 'copy' && /^(ui|crash|main-process\/menu)\//.test(file) && /^[A-Z][a-z]+ [a-z]/.test(text))) &&
          /[a-z]{2}/i.test(text) && !/^[a-z]+(-[a-z]+)+$/.test(text)) {
        pending.set(key,{file,tag,text,line})
      }
      continue
    }
    if (direct !== undefined) used.add(key)
    if (value === text) continue
    edits.push(...editsFor(row,value))
    hits++
    if (!direct) glossaryHits++
  }
  if (display) {
    const extra = display.finish(used)
    edits.push(...extra)
    hits += extra.length
  }
  const output = rewrite(source,edits)
  const untranslated = [], preserved = []
  for (const item of pending.values()) {
    const reason = keepReason(item)
    if (reason) preserved.push({...item,reason})
    else untranslated.push(item)
  }
  return { output, edits, hits, glossaryHits, pending:untranslated, preserved }
}
module.exports = { translate, rules, rulesHash }
