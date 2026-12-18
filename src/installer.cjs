'use strict'
// Read selected resources from the verified Windows x64 Squirrel installer, without launching it.
const fs = require('node:fs')
const path = require('node:path')
const { inflateRawSync } = require('node:zlib')
const assert = require('node:assert/strict')
const { sha, json, dict } = require('./lib.cjs')
const targetVersion = '4.0.1'
const defaultInstaller = path.join(__dirname,'../local/GitHubDesktopSetup-x64-'+targetVersion+'.exe')
const packages = {
  "4.0.0": {
    "setup": "83b52decb7be64eac69e8ed641b320c1f26ad5b4958923411c8744e1f3b7886a",
    "pack": "7b75cb617900cc0a825db979947736d58a5273f39bac5739c74b8fbfd94dc47d"
  },
  "4.0.1": {
    "setup": "49f7ea69467dfcdd8e7deb5ef18ad59eada567e70e33f2b63cdca88dc2f36f9f",
    "pack": "358b7fd6fbb3733996b0bddf96e54b42e4bacc9d21d9de31dd8afa1851d660b3"
  }
}

// Squirrel embeds a ZIP after a PE prefix. Central directory offsets are relative to the ZIP.
function entry(bytes, name, limit) {
  const eocd = bytes.lastIndexOf('PK\x05\x06')
  assert(eocd >= 0, '没有找到 ZIP 目录')
  const directory = eocd - bytes.readUInt32LE(eocd + 12)
  const base = directory - bytes.readUInt32LE(eocd + 16)
  for (let offset = directory; offset < eocd;) {
    assert.equal(bytes.readUInt32LE(offset), 0x02014b50)
    const length = bytes.readUInt16LE(offset + 28)
    const end = offset + 46 + length
    if (bytes.toString('utf8', offset + 46, end) === name) {
      const header = base + bytes.readUInt32LE(offset + 42)
      assert.equal(bytes.readUInt32LE(header), 0x04034b50)
      const start = header + 30 + bytes.readUInt16LE(header + 26) + bytes.readUInt16LE(header + 28)
      const method = bytes.readUInt16LE(offset + 10)
      const size = bytes.readUInt32LE(offset + 24)
      assert(size <= limit && (method === 0 || method === 8))
      const raw = bytes.subarray(start, start + bytes.readUInt32LE(offset + 20))
      const output = method === 8 ? inflateRawSync(raw,{maxOutputLength:limit}) : raw
      assert.equal(output.length, size)
      return output
    }
    offset = end + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32)
  }
  throw Error('找不到资源 ' + name)
}
function resources(input) {
  const bytes = fs.readFileSync(input)
  const hash = sha(bytes)
  const version = Object.keys(packages).find(v=>[packages[v].setup,packages[v].pack].includes(hash))
  assert(version, '仅支持已核验的官方 4.0.0 或 4.0.1 Windows x64 安装器或完整包')
  const expected = packages[version]
  const pack = hash === expected.setup ? entry(bytes, 'GitHubDesktop-'+version+'-full.nupkg', 320000000) : bytes
  assert(sha(pack) === expected.pack,'内嵌完整包校验失败')
  const files = new Map()
  function add(name) {
    const data = entry(pack, 'lib/net45/resources/app/' + name, 64000000)
    files.set(name,data)
    return data
  }
  assert.equal(JSON.parse(add('package.json')).version,version)
  for (const [name,expected] of Object.entries(json(dict('originals'))[version])) {
    assert(['main.js','renderer.js','crash.js'].includes(name))
    assert.equal(sha(add(name)),expected.js)
    assert.equal(sha(add(name+'.map')),expected.map)
  }
  assert.equal(files.size,7)
  return files
}
if (require.main === module) {
  const files = resources(process.argv[2] || defaultInstaller)
  if (process.argv[3] === '--copy') {
    const version = JSON.parse(files.get('package.json')).version
    const dir = path.join(__dirname,'../samples',version)
    fs.mkdirSync(dir,{recursive:true})
    assert.equal(fs.realpathSync(dir),dir)
    assert.equal(fs.readdirSync(dir).length,0,'副本目录非空，未覆盖')
    for (const [name,bytes] of files) fs.writeFileSync(path.join(dir,name),bytes,{flag:'wx'})
    console.log(dir)
  } else console.log('校验通过，已在内存中读取', files.size, '个资源文件。')
}
module.exports = { resources, defaultInstaller, targetVersion }
