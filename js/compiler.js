import { zampogna } from './vendor/zampogna-web.js'
import { presets, sources } from './vendor/examples.js'

// Saved Playground tabs may still include the two shared files by their old paths.
const exampleFiles = {
  ...sources,
  'brickworks/dynamics.crm': sources['effects/dynamics.crm'],
  'brickworks/synth.crm': sources['synth/synth.crm']
}

// Saved patches already define the demo now appended to their model.
const patchModels = {}
for (const name of ['auto_wah', 'clipper', 'sidechain', 'spring']) {
  const { filename } = presets[name]
  patchModels[filename] = sources[filename].split('\ny = ' + name + '(', 1)[0].trimEnd()
}

// Tab names are file paths. Spaces, # and ? are literal characters.
function resolve(from, name) {
  const path = name.startsWith('/') ? name : from.slice(0, from.lastIndexOf('/') + 1) + name
  const parts = []
  for (const part of path.split('/')) {
    if (part === '..') parts.pop()
    else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/')
}

function list(text) {
  return text.split(',').map(s => s.trim()).filter(Boolean)
}

function pairs(text, numeric) {
  const result = Object.create(null)
  for (const pair of list(text)) {
    const [key, value, extra] = pair.split('=').map(s => s.trim())
    if (!key || !value || extra !== undefined) throw new Error('Expected name=value in ' + pair)
    if (Object.hasOwn(result, key)) throw new Error('Duplicate name: ' + key)
    if (numeric && !Number.isFinite(+value)) throw new Error('Expected a number for ' + key)
    result[key] = numeric ? +value : value
  }
  return result
}

export function settings({ entry, controls, initial, includePaths, optimizations, debug }) {
  if (!entry.trim()) throw new Error('Enter a block name.')
  const values = Object.create(null)
  const inputs = pairs(initial, true)
  for (const key of list(controls)) {
    if (!/^[a-zA-Z_]\w*$/.test(key)) throw new Error('Expected a control name. Set its value in Initial values.')
    if (Object.hasOwn(values, key)) throw new Error('Duplicate control: ' + key)
    values[key] = inputs[key] ?? 0
    delete inputs[key]
  }
  const passes = optimizations.trim()
  return {
    entry: entry.trim(), values, initial: inputs, includePaths: list(includePaths), debug: !!debug,
    optimizations: !passes || passes === 'all' ? undefined : passes === 'none' ? [] : list(passes)
  }
}

export function exportSettings(bindings, headers) {
  return { bindings: pairs(bindings, false), headers: list(headers) }
}

function compileOptions({ values, initial, optimizations, debug }) {
  return { controls: Object.keys(values), initial: { ...initial, ...values }, optimizations, debug }
}

export function formatPairs(values, separator = ',') {
  return Object.entries(values).map(([k, v]) => k + '=' + (Object.is(v, -0) ? '-0' : v)).join(separator)
}

function shellArg(s) {
  return /^[\w+.,/:=@-]+$/.test(s) ? s : "'" + s.replaceAll("'", "'\\''") + "'"
}

export function buildCommand(project, target, { bindings = {}, headers = [] } = {}) {
  const { entry, filename = 'main.crm', includePaths = [] } = project
  const { controls, initial, optimizations, debug } = compileOptions(project)
  const args = ['zampogna', '-i', entry, '-t', target]
  if (controls.length) args.push('-c', controls.join(','))
  if (Object.keys(initial).length) args.push('-V', formatPairs(initial))
  for (const dir of includePaths) args.push('-I', dir)
  if (optimizations) args.push('-O', optimizations.join(',') || 'none')
  if (Object.keys(bindings).length) args.push('-B', formatPairs(bindings))
  if (headers.length) args.push('-H', headers.join(','))
  if (debug) args.push('-d', 'true')
  args.push(filename.startsWith('-') ? './' + filename : filename)
  return args.map(shellArg).join(' ')
}

// Source offsets must use the same line endings as a textarea.
function editorText(text) {
  return text.replace(/\r\n?/g, '\n')
}

export function graphs(project, { bindings, headers } = {}) {
  const { code, entry, values, filename = 'main.crm', files = {}, includePaths, debug } = project
  const includes = new Map()
  const program = zampogna.buildGraph(editorText(code), {
    filename, includePaths, bindings, debug, sourceMap: true,
    resolve,
    readFile: path => {
      let source = files[path] ?? exampleFiles[path]
      if (source == null) return
      if (filename.startsWith('patches/') && source === sources[path])
        source = patchModels[path] ?? source
      includes.set(path, source)
      return editorText(source)
    }
  })
  const flat = zampogna.flatten(program, entry)
  const controls = Object.keys(values)
  let cache
  return {
    definitions: program.definitions,
    sourceMap: program.sourceMap,
    filename,
    includes,
    flat,
    values,
    inspect() {
      if (!cache || controls.some(k => values[k] !== cache.initial[k])) {
        const opts = compileOptions(project)
        cache = { initial: opts.initial, snapshot: zampogna.inspect(flat, { ...opts, sourceMap: true }) }
      }
      return cache.snapshot
    },
    compile: target => zampogna.compileGraph(flat, target, { ...compileOptions(project), bindings, headers }),
    processor() {
      const { process } = this.inspect().optimized
      const source = this.compile('js').find(f => f.name === 'processor.js').str
      const inputs = process.inputs.filter(id => process.rates[id] === 'audio').length
      const memoryless = !process.nodes.some(n => n.op === 'DELAY1_EXPR')
      return { source, inputs, outputs: process.outputs.length, memoryless }
    }
  }
}

export function diagnostic(error) {
  const text = (error.message || String(error)).replace(/^\*+Error\*+ /, '').split('. Scope:')[0]
  const match = /^(.+?):(\d+): (.*)/.exec(text)
  if (!match) return { message: text }
  const [, file, line, reason] = match
  const hash = error.hash
  let message = reason
  if (hash?.token === 1) message = 'Unexpected end of file'
  else if (hash?.text) message = 'Unexpected ' + JSON.stringify(hash.text)
  return { message, location: { file, line: Number(line) } }
}
