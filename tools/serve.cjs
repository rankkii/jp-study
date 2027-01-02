// UX5.1 개발용 서버. 명시된 정적 파일만 루프백에서 제공한다.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const http = require('node:http')
const root = path.resolve(__dirname, '..')
const src = path.join(root, 'src/ux51')
const files = new Map()
const worker = fs.readFileSync(path.join(src, 'worker.js'), 'utf8')
const release = JSON.parse(worker.split('const release=')[1].split(',pin=')[0].split('\n')[0])
const manifest = JSON.parse(release.payload)
const sha = b => crypto.createHash('sha256').update(b).digest('hex')
for (const [name, hash] of Object.entries(manifest.files)) {
  const local = path.join(src, name === 'index.html' ? 'index.html.source' : name)
  const file = fs.existsSync(local) ? local : path.join(root, name)
  if (sha(fs.readFileSync(file)) !== hash) throw Error('파일 해시 불일치 ' + name)
  files.set(name, file)
}
files.set('worker.js', path.join(src, 'worker.js'))
const ids = new Set()
for (const name of fs.readdirSync(path.join(src, 'open'))) {
  const file = path.join(src, 'open', name)
  const bytes = fs.readFileSync(file)
  if (sha(bytes) + '.json' !== name) throw Error('데이터 해시 불일치 ' + name)
  for (const row of JSON.parse(bytes)) {
    if (!row.id || ids.has(row.id)) throw Error('ID 오류 ' + row.id)
    ids.add(row.id)
  }
  files.set('open/' + name, file)
}
if (ids.size !== 21303) throw Error('UX5.1 원본 ID 수 불일치')
console.log(manifest.version, ids.size, 'IDs')
if (process.argv.includes('--check')) process.exit(0)
const types = {html:'text/html', js:'text/javascript', css:'text/css', json:'application/json',
  webmanifest:'application/manifest+json', svg:'image/svg+xml', png:'image/png', ttf:'font/ttf',
  woff2:'font/woff2', txt:'text/plain;charset=utf-8'}
const base = '/jp-study/'
http.createServer((req,res) => {
  const route = (req.url || '').split('?')[0]
  const key = route.startsWith(base) && (route.slice(base.length) || 'index.html')
  if (req.headers.host !== '127.0.0.1:5311' || !files.has(key) || !['GET','HEAD'].includes(req.method)) {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, {'Content-Type':types[key.split('.').pop()] || 'application/octet-stream',
    'Cache-Control':'no-cache', 'X-Content-Type-Options':'nosniff'})
  if (req.method === 'HEAD') return res.end()
  fs.createReadStream(files.get(key)).pipe(res)
}).listen(5311,'127.0.0.1',()=>console.log('http://127.0.0.1:5311/jp-study/ (음원 묶음 제외)'))
