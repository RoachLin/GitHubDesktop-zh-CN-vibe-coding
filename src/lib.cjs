'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { SourceMap } = require('node:module')
const { createHash } = require('node:crypto')
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const read = file => fs.readFileSync(file, 'utf8')
const json = file => JSON.parse(read(file).replace(/^\uFEFF/, ''))
const pretty = data => JSON.stringify(data, null, 2) + '\n'
const dict = name => path.join(__dirname, '../dictionary', name + '.json')

function loadParser() {
  try { return require('acorn') } catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND') throw e
  }
  for (const root of [process.env.LOCALAPPDATA + '/Programs', process.env.ProgramFiles]) {
    const dir = path.join(root || '', 'Microsoft VS Code')
    if (!fs.existsSync(dir)) continue
    for (const version of ['', ...fs.readdirSync(dir).filter(x => /^[a-f0-9]{8,}$/i.test(x)).sort().reverse()]) {
      const vendor = path.join(dir, version, 'resources/app/extensions/ms-vscode.js-debug/src/vendor/acorn.js')
      if (fs.existsSync(vendor)) return require(vendor)
    }
  }
  throw Error('找不到 Acorn 8，请检查 VS Code 的 JS 调试扩展或本地 acorn 模块。')
}
const acorn = loadParser()
const parse = source => acorn.parse(source, { ecmaVersion: 'latest', locations: true })
const prop = node => node?.key?.name ?? node?.key?.value
const uiProps = /^(label|title|message|description|detail|tooltip|toolTip|placeholder|aria-label|ariaLabel|alt|text|buttonText|confirmButtonText|cancelButtonText|summary|caption|bannerText|accessibilityLabel)$/i
const blocked = /^(id|key|className|class|role|type|value|name|event|url|src|href|target|command|code|accelerator|action|path|style|data-.*|testId|htmlFor|kind|status|icon|sha|ref|hash|method|mode|defaultValue|prompt|systemPrompt|args|format|channel|pattern|regex|token|selector)$/
const placeholder = /\{(\d+)\}/g
const markers = s => Array.from(s.matchAll(placeholder), m => m[0]).join(',')

// Only the reviewed UI fragments inside expressions may bypass the normal exclusions.
// Use original TS lines, not minified byte offsets. A changed source line fails closed.
const displayFragments = {
  'main-process/menu/build-default-menu.ts': { 350: ['shell'], 368: ['external editor'] },
  'ui/preferences/git.tsx': { 475: ['Done editing','Edit'] },
  'ui/lib/git-email-not-found-warning.tsx': { 50: ['does not match','matches'] },
  'lib/copilot-error.ts': { 191: ['second','seconds'], 195: ['second','seconds'] },
  'ui/changes/commit-message.tsx': { 1946: ['Commit'], 1985: ['file','files'] },
  'ui/changes/no-changes.tsx': { 573: ['commit','commits'], 630: [' and '], 631: ['the remote'], 640: [' and '] },
  'ui/push-needs-pull/push-needs-pull-warning.tsx': { 53: ['Fetch'] },
  'ui/toolbar/push-pull-button.tsx': { 218: ['Pull, push, or fetch'], 237: ['Hang on…'] },
  'ui/repository-rules/repo-rules-failure-list.tsx': { 34: ['it','them'], 43: ['s'] },
  'ui/repositories-list/repository-list-item.tsx': { 171: ['s'] },
  'ui/branches/pull-request-list.tsx': { 136: ['s'] },
  'ui/diff/side-by-side-diff.tsx': { 1584: ['s'] },
  'ui/history/commit-list.tsx': { 225: ['s'], 366: ['s'] },
  'ui/lib/plural.ts': { 3: ['s'] },
  'ui/open-pull-request/open-pull-request-header.tsx': { 80: ['s'] },
  'ui/check-runs/ci-check-run-rerun-dialog.tsx': { 192: ['s'], 197: ['failed '], 200: ['failed '], 215: ['s'] },
}

// Particular dialogs pass user-facing explanations through Error constructors.
const errorLines = {
  'ui/preferences/copilot-user-settings.tsx': [260,282],
  'ui/changes/commit-message.tsx': [804,849],
  'ui/history/compare.tsx': [318,698],
  'ui/lib/branch-name-rule-validation.tsx': [101,109],
  'ui/clone-repository/clone-repository.tsx': [733,753,762,769,782,838,854],
  'ui/create-branch/create-branch-dialog.tsx': [298,363,377],
  'ui/lib/enterprise-validate-url.ts': [20,33,39],
}

// Explicitly reviewed messages. Never apply glossary substitutions to Git arguments,
// output matchers, default commit messages, or progress parser step names.
function gitMessage(file, line, text) {
  if (file === 'lib/git/core.ts') return line >= 499 && line <= 617
  const titles = {
    'lib/git/checkout.ts': [112,121,173],
    'lib/git/submodule.ts': [62,85,119],
    'lib/git/clone.ts': [253],
    'lib/git/fetch.ts': [52],
    'lib/git/pull.ts': [67],
    'lib/git/push.ts': [79],
    'lib/git/rebase.ts': [384,596],
    'lib/git/config.ts': [173,220,226],
    'lib/git/apply.ts': [81],
    'lib/git/diff.ts': [203,304,608],
    'lib/git/worktree.ts': [179],
    'lib/git/gitignore.ts': [9],
    'lib/git/rev-parse.ts': [77],
    'lib/git/remote.ts': [54],
  }
  return titles[file]?.includes(line) && /^[A-Z]/.test(text)
}

function classify(node, parents, file) {
  if (!file || !/^(ui|main-process|lib|models|crash)\//.test(file) ||
      /^(lib\/git\/|lib\/copilot-(?!error\.)|models\/app-menu|ui\/dispatcher\/)/.test(file)) return ''
  let tag = 'copy'
  let current = node
  for (let i = parents.length - 1; i >= 0; i--) {
    const p = parents[i]
    if (p.type === 'Property') {
      if (p.key === current || blocked.test(prop(p))) return ''
      if (uiProps.test(prop(p))) tag = 'prop:' + prop(p)
      break
    }
    if (p.type === 'CallExpression' || p.type === 'NewExpression') {
      const fn = p.callee.property?.name || p.callee.name || ''
      if (fn === 'createElement') {
        if (p.arguments.indexOf(current) < 2) return ''
        tag = 'jsx'
      } else if (/^(send|invoke|emit|dispatch|on|once|log|warn|error|info|debug|trace|includes|startsWith|endsWith|match|test|split|join|replace|replaceAll|exec|setItem|getItem|querySelector|addEventListener|RegExp|URL|Error)$/.test(fn)) return ''
      break
    }
    // Translate only the two noun literals within Copilot's selected-file count.
    if (p.type === 'TemplateLiteral' && file === 'ui/changes/copilot-commit-panel.tsx' &&
        current.type === 'ConditionalExpression' && current.consequent.value === 'file' &&
        current.alternate.value === 'files' && [current.consequent,current.alternate].includes(node)) {
      return 'file-count'
    }
    // Compiled TypeScript string enums, e.g. e.Modified="Modified".
    if (p.type === 'AssignmentExpression' && p.left.type === 'MemberExpression' &&
        p.right === node && p.left.property.name === node.value) return ''
    if ((p.type === 'SwitchCase' && current === p.test) ||
        (p.type === 'ConditionalExpression' && current === p.test) ||
        (p.type === 'BinaryExpression' && p.operator !== '+') ||
        ['MemberExpression','TaggedTemplateExpression','ImportExpression','Directive','TemplateLiteral'].includes(p.type)) return ''
    if (/Statement$|Function|Declaration/.test(p.type)) break
    current = p
  }
  return tag
}

// Source-map columns and Acorn offsets are UTF-16 units. Only keep ranges of string contents.
function collect(source, mapData, inspect) {
  const map = new SourceMap(mapData)
  const rows = [], stack = []
  function visit(n) {
    if (inspect) inspect(n, map)
    const template = n.type === 'TemplateLiteral'
    if (template || (n.type === 'Literal' && typeof n.value === 'string')) {
      const pieces = template ? n.quasis.map(q => q.value.cooked) : [n.value]
      if (pieces.every(v => v !== null)) {
        const text = pieces.map((s,i) => i ? '{' + (i-1) + '}' + s : s).join('')
        const { line, column } = n.loc.start
        let item = map.findEntry(line - 1, column)
        if (!item.originalSource) {
          const parent = stack.at(-1)
          if (parent?.callee?.property?.name === 'createElement') {
            const start = parent.loc.start
            item = map.findEntry(start.line - 1, start.column)
          }
        }
        const file = item.originalSource?.match(/\/app\/src\/([^?#]+\.tsx?)(?:[?#].*)?$/)?.[1] || ''
        const lineNumber = item.originalLine+1
        let tag = classify(n, stack, file)
        if (displayFragments[file]?.[lineNumber]?.includes(text)) {
          tag = 'fragment'
        } else if (file.startsWith('lib/git/') && gitMessage(file,lineNumber,text)) {
          tag = 'git-message'
        } else if (errorLines[file]?.includes(lineNumber) && /^[A-Z]/.test(text)) {
          tag = 'dialog-error'
        }
        const ranges = template ? n.quasis.map(q => [q.start, q.end]) : [[n.start+1, n.end-1]]
        rows.push({ text, file, tag, line: item.originalLine + 1, template, ranges })
      }
    }
    stack.push(n)
    for (const key in n) {
      const child = n[key]
      if (Array.isArray(child)) {
        for (const sub of child) if (sub?.type) visit(sub)
      } else if (child?.type) visit(child)
    }
    stack.pop()
  }
  visit(parse(source))
  return rows
}

function protectedText(r) {
  return !r.tag || !/[a-zA-Z]/.test(r.text) || /^(https?:|mailto:|data:|--|[.#/][a-z-]+$)/.test(r.text) ||
    /^(Create|Delete|Update) \{0\}$/.test(r.text) ||
    /^(Cherry-pick|Merge|Rebase|Commit|Push|Pull|Fetch|Branch|Repository|History|Changes)$/.test(r.text) && r.tag === 'copy' ||
    (r.text === 'en-US' && r.file !== 'lib/format-relative.ts')
}
function editsFor(row, value) {
  if (typeof value !== 'string' || markers(row.text) !== markers(value)) throw Error('占位符不一致 ' + row.text)
  const pieces = row.template ? value.split(/\{\d+\}/) : [value]
  if (pieces.length !== row.ranges.length) throw Error('模板参数冲突 ' + row.text)
  return row.ranges.map(([start, end], i) => {
    const body = JSON.stringify(pieces[i]).slice(1,-1).replaceAll("'", "\\'").replaceAll('\u2028','\\u2028').replaceAll('\u2029','\\u2029')
    return { start, end, value: row.template ? body.replaceAll('\x60','\\\x60').replaceAll('$'+'{','\\$'+'{') : body }
  })
}
function rewrite(source, edits) {
  let cursor = 0
  const out = []
  for (const { start, end, value } of edits.sort((a,b) => a.start - b.start)) {
    if (start < cursor || start > end) throw Error('替换范围重叠')
    out.push(source.slice(cursor, start), value)
    cursor = end
  }
  out.push(source.slice(cursor))
  const result = out.join('')
  parse(result)
  return result
}
module.exports = { sha, read, json, pretty, dict, collect, markers, protectedText, editsFor, rewrite }
