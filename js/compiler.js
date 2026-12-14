import { zampogna } from './vendor/zampogna-web.js'
import { sources } from './vendor/examples.js'

export function graphs({ code, entry, values, filename = 'main.crm', files = {} }) {
  const program = zampogna.buildGraph(code, {
    filename,
    resolve: (from, name) => new URL(name, 'https://local/' + from).pathname.slice(1),
    readFile: path => files[path] ?? sources[path]
  })
  const flat = zampogna.flatten(program, entry)
  const controls = Object.keys(values)
  let cache
  return {
    definitions: program.definitions,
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
