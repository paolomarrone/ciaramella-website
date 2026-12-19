import { loops } from './loops.js'
import { titles } from './plot.js'
import { firstBlock } from './syntax.js'

export function sourceProject(filename, code) {
  return { filename, code, entry: firstBlock(code) || 'main', values: {} }
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function numbers(value) {
  return record(value) && Object.values(value).every(Number.isFinite)
}

export function validProject(project) {
  if (!record(project)) return false
  const { code, entry, filename, values, initial = {}, defaults = {}, ranges = {},
    plot = 'frequency', includePaths = [], optimizations = [] } = project
  return typeof code === 'string' && typeof entry === 'string' &&
    (filename === undefined || typeof filename === 'string') &&
    numbers(values) && numbers(initial) && numbers(defaults) &&
    record(ranges) && Object.values(ranges).every(Array.isArray) &&
    Array.isArray(includePaths) && Array.isArray(optimizations) &&
    typeof plot === 'string' && Object.hasOwn(titles, plot)
}

export function validSession(session) {
  if (!Array.isArray(session?.files) || !Number.isInteger(session.active) || !session.files[session.active]) return false
  return session.files.every(file => validProject(file?.project) &&
    (file.view === undefined || (typeof file.view === 'string' && Object.hasOwn(titles, file.view))) &&
    (file.exports === undefined || record(file.exports)))
}

// Share the entry and its resolved includes, never the whole set of open tabs.
export function snapshot(project, includes, { view, target, exports }) {
  const { filename, code, entry, values, initial, defaults, ranges, input, response,
    includePaths, optimizations, debug } = project
  const main = { filename, code, entry, values, initial, defaults, ranges, response,
    input: loops.has(input) ? input : undefined, includePaths, optimizations, debug }
  const files = [{ project: main, view, exports }]
  for (const [filename, code] of includes)
    files.push({ project: sourceProject(filename, code) })
  return { files, active: 0, target }
}

// Bound the expanded data before parsing a link supplied by someone else.
const limit = 1024 * 1024

export async function encodeShare(session) {
  const data = new Blob([JSON.stringify(session)])
  if (data.size > limit) throw new Error('Project too large for a link. Use Export instead.')
  const stream = data.stream().pipeThrough(new CompressionStream('deflate'))
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export async function decodeShare(text) {
  if (text.length > 2 * limit) throw new Error('Link too long')
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'))
  const data = new Blob([Uint8Array.from(binary, c => c.charCodeAt(0))])
  const reader = data.stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.length
    if (size > limit) {
      await reader.cancel()
      throw new Error('Project too large')
    }
    chunks.push(value)
  }
  return JSON.parse(await new Blob(chunks).text())
}
