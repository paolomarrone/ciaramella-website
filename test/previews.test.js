import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { examples, groups } from '../js/catalog.js'

const root = new URL('../', import.meta.url)
const origin = 'https://ciaramella.lallero.dev'

function preview(path, id) {
  const file = new URL(path.endsWith('.html') ? path : path + 'index.html', root)
  const html = readFileSync(file, 'utf8')
  const head = html.split('</head>')[0]
  const tags = Object.fromEntries([...head.matchAll(/<meta property="og:(.*?)" content="(.*?)">/g)]
    .map(([, name, value]) => [name, value]))
  assert.ok(tags.title && tags.description, path)
  assert.equal(tags.url, origin + '/' + path)
  const image = 'assets/previews/' + id + '.png'
  assert.equal(tags.image, origin + '/' + image)
  const png = readFileSync(new URL(image, root))
  assert.ok(png.length < 600000, image)
  assert.equal(png.readUInt32BE(16), 1200, image)
  assert.equal(png.readUInt32BE(20), 630, image)
  return { html, tags }
}

test('each page has a static link preview', () => {
  for (const file of readdirSync(root).filter(name => name.endsWith('.html')))
    preview(file === 'index.html' ? '' : file, file.slice(0, -5))
})

test('each gallery URL serves the matching block and preview without JavaScript', () => {
  for (const id of Object.values(groups).flat()) {
    const { html, tags } = preview('examples/' + id + '/', id)
    assert.equal(tags.title, examples[id].title)
    assert.ok(html.includes('<ciaramella-example example="' + id + '">'), id)
  }
})
