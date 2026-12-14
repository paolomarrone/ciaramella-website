import { zampogna } from './vendor/zampogna-web.js'
import { sources } from './vendor/examples.js'

// Tab names are file paths. Spaces, # and ? are literal characters.
function resolve(from, name) {
  const parts = name.startsWith('/') ? [] : from.split('/').slice(0, -1)
  for (const part of name.split('/')) {
    if (part === '..') parts.pop()
    else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/')
}

export function graphs({ code, entry, values, filename = 'main.crm', files = {} }) {
  const includes = new Set()
  const program = zampogna.buildGraph(code, {
    filename,
    resolve,
    readFile: path => {
      includes.add(path)
      return files[path] ?? sources[path]
    }
  })
  const flat = zampogna.flatten(program, entry)
  const controls = Object.keys(values)
  let cache
  return {
    definitions: program.definitions,
    includes,
    flat,
    values,
    inspect(cse = true) {
      if (!cache || cache.cse !== cse || controls.some(k => values[k] !== cache.initial[k])) {
        const initial = { ...values }
        cache = { cse, initial, snapshot: zampogna.inspect(flat, { controls, initial, optimizations: { cse } }) }
      }
      return cache.snapshot
    },
    compile: target => zampogna.compileGraph(flat, target, { controls, initial: values }),
    processor() {
      const { process } = this.inspect().optimized
      const source = this.compile('js').find(f => f.name === 'processor.js').str
      const inputs = process.inputs.filter(id => process.rates[id] === 'audio').length
      return { source, inputs, outputs: process.outputs.length }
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
