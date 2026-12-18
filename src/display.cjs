'use strict'

// These values also drive CSS selectors, DOM ids or control flow. Localize
// the final text nodes only. Source lines refer to the verified 4.0.0 and 4.0.1 maps.
const status = 'lib/status.ts'
const create = 'ui/add-repository/create-repository.tsx'
const email = 'ui/lib/git-config-user-form.tsx'
const conflict = 'ui/lib/conflicts/unmerged-file.tsx'
const failures = 'ui/repository-rules/repo-rules-failure-list.tsx'
const sites = new Map([
  ['ui/changes/changed-file.tsx:113', ['tooltip',status]],
  ['ui/history/committed-file-item.tsx:42', ['tooltip',status]],
  ['ui/diff/diff-header.tsx:45', ['title',status]],
  ['ui/changes/changed-file.tsx:79', ['reader',status]],
  ['ui/history/file-list.tsx:68', ['reader',status]],
  [create+':582', ['option',create]],
  [create+':607', ['option',create]],
  [email+':196', ['option',email]],
  [conflict+':153', ['div',conflict]],
  [failures+':66', ['label',failures]],
])

function displayEdits(source,translations) {
  const found = new Map()
  function inspect(node,map) {
    let kind, value, anchor
    if (node.type === 'Property' && ['tooltip','title'].includes(node.key.name) &&
        node.value.type === 'Identifier') {
      kind = node.key.name
      anchor = value = node.value
    } else if (node.type === 'TemplateLiteral' && node.expressions[1]?.type === 'CallExpression') {
      kind = 'reader'
      anchor = value = node.expressions[1]
    } else if (node.type === 'CallExpression' && node.callee.property?.name === 'createElement' &&
               (['option','label'].includes(node.arguments[0]?.value) ||
                (node.arguments[0]?.value === 'div' && node.arguments[1]?.properties?.[0]?.value?.value === 'file-conflicts-status'))) {
      kind = node.arguments[0].value
      anchor = node.callee.property
      value = node.arguments[2]
    } else return

    const {line,column} = anchor.loc.start
    const entry = map.findEntry(line-1,column)
    const file = entry.originalSource?.split('/app/src/').pop()
    const site = file+':'+(entry.originalLine+1)
    const spec = sites.get(site)
    if (!spec || spec[0] !== kind) return
    if (found.has(site) || !value) throw Error('显示位置不唯一或缺失 '+site)
    const {start,end} = value
    const expr = source.slice(start,end)
    const group = spec[1]
    const labels = translations[group].display
    if (!labels || Object.values(labels).some(v=>typeof v!=='string' || !v)) {
      throw Error('无效的显示词典 '+group)
    }
    let replacement
    if (kind === 'div') {
      if (value.type !== 'Identifier') throw Error('冲突摘要结构变化 '+site)
      replacement = '('+expr+'==="No conflicts remaining"?'+
        JSON.stringify(labels['No conflicts remaining'])+':'+expr+')'
    } else if (kind === 'option') {
      const field = node.arguments[1].properties.find(p=>p.key?.name==='value')?.value
      if (!field || source.slice(field.start,field.end)!==expr ||
          !/^[\w$]+(?:\.name)?$/.test(expr)) throw Error('下拉选项结构变化 '+site)
      replacement = group === email ? JSON.stringify(labels.Other) :
        '('+expr+'==="None"?'+JSON.stringify(labels.None)+':'+expr+')'
    } else {
      if (kind === 'reader') {
        if (!/^\(0,[\w$]+\.[\w$]+\)\([\w$]+\)$/.test(expr)) throw Error('读屏表达式变化 '+site)
      } else if ((kind !== 'label' && entry.name !== 'fileStatus') ||
                 value.type !== 'Identifier') throw Error('状态提示结构变化 '+site)
      replacement = '('+JSON.stringify(labels)+')['+expr+']'
    }
    found.set(site,{start,end,value:replacement})
  }

  function finish(used) {
    for (const [site,[,group]] of sites) {
      if (!found.has(site)) throw Error('缺少已审核的显示位置 '+site)
      for (const key of Object.keys(translations[group].display)) {
        used.add(JSON.stringify([group,'display',key]))
      }
    }
    return [...found.values()]
  }
  return { inspect, finish }
}
module.exports = { displayEdits }
