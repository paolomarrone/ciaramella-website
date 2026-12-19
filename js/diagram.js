// Display nodes and ports are separate from the compiler's immutable snapshots.
const symbols = {
  PLUS_EXPR: '+', MINUS_EXPR: '−', TIMES_EXPR: '×', DIV_EXPR: '÷', UMINUS_EXPR: '−',
  EQUAL_EXPR: '=', NOTEQUAL_EXPR: '≠', LESS_EXPR: '<', LESSEQUAL_EXPR: '≤',
  GREATER_EXPR: '>', GREATEREQUAL_EXPR: '≥', AND_EXPR: '&&', OR_EXPR: '||', NOT_EXPR: '!',
  DELAY1_EXPR: 'z⁻¹', IF_THEN_ELSE: 'if'
}

function producers(nodes) {
  const sources = new Map()
  for (const n of nodes)
    for (const s of n.outputs) sources.set(s, n)
  return sources
}

function number(value) {
  return String(+value.toPrecision(5))
}

function label(n) {
  if (n.op === 'NUMBER') return number(n.value)
  return n.name || symbols[n.op] || n.op
}

// Branches and nested blocks can read signals from their enclosing scopes.
function captures(definitions, def) {
  const local = producers(def.nodes)
  const signals = new Set()
  function read(s) {
    if (!local.has(s)) signals.add(s)
  }
  for (const n of def.nodes) {
    n.inputs.forEach(read)
    if (n.initial != null) read(n.initial)
    const children = n.branches || (n.definition != null ? [n.definition] : [])
    for (const id of children) {
      const child = definitions[id]
      if (child.parent !== 0) captures(definitions, child).forEach(read)
    }
  }
  return signals
}

// Resolve a signal in a definition to its rate in this particular call.
function blockRates(model, instance, rates) {
  const { definitions, flat } = model
  const scope = new Set([0])
  for (let i = instance; i != null; i = flat.instances[i].parent) scope.add(i)
  const result = {}
  const def = definitions[flat.instances[instance].definition]
  const calls = new Map(def.nodes.filter(n => n.definition != null).map(n => [n.id, n]))
  const origins = new Map()
  for (const i of scope)
    for (const n of definitions[flat.instances[i].definition].nodes) origins.set(n.id, n)

  // A block call has no node in Flat. Its pins are the child's output variables.
  const pins = new Map()
  flat.instances.forEach((v, i) => {
    if (v.parent !== instance || !calls.has(v.call)) return
    const child = definitions[v.definition]
    const vars = producers(child.nodes)
    const ids = new Map()
    child.outputs.forEach((s, j) => ids.set(vars.get(s).id, calls.get(v.call).outputs[j]))
    pins.set(i, ids)
  })
  for (const n of flat.nodes) {
    if (scope.has(n.instance)) {
      origins.get(n.origin).outputs.forEach((s, j) => { result[s] = rates[n.outputs[j]] })
    } else {
      const pin = pins.get(n.instance)?.get(n.origin)
      if (pin != null) result[pin] = rates[n.outputs[0]]
    }
  }
  return result
}

export function diagram(model, { stage = 'blocks', phase = 'process', instance = 1 } = {}) {
  const { definitions, flat, values } = model
  const blocks = stage === 'blocks'
  const snapshot = model.inspect()
  const pair = snapshot[stage]
  const init = pair && phase === 'init'
  const graph = blocks ? definitions[flat.instances[instance].definition] : pair ? pair[phase] : flat
  const source = producers(graph.nodes)
  const nodes = [...graph.nodes]
  if (blocks) {
    const outer = producers(definitions.flatMap(d => d.nodes))
    for (const s of captures(definitions, graph)) {
      const { id, op, name } = outer.get(s)
      const n = { id, op, name, inputs: [], outputs: [s], capture: true }
      nodes.unshift(n)
      source.set(s, n)
    }
  }
  const related = new Map()
  function attach(id, node) {
    if (!related.has(id)) related.set(id, new Set())
    related.get(id).add(node.id)
  }
  const fixed = new Set()
  // Keep the sign with a literal, including negative arguments to calls.
  if (blocks) nodes.forEach((n, i) => {
    if (n.op !== 'UMINUS_EXPR') return
    const value = source.get(n.inputs[0])
    if (value.op !== 'NUMBER') return
    fixed.add(n.inputs[0])
    attach(n.id, value)
    nodes[i] = { ...n, op: 'NUMBER', inputs: [], value: -value.value }
    source.set(n.outputs[0], nodes[i])
  })
  const prepared = snapshot.prepared.process.rates
  const rates = blocks ? blockRates(model, instance, prepared) : graph.rates || prepared
  const inputs = new Set(graph.inputs)
  const outputs = new Set(graph.outputs)
  const process = init && producers(pair.process.nodes)
  const names = new Map()
  const aliases = new Map()
  // Keep the variable name on its producer's port instead of drawing a box per assignment.
  if (blocks) {
    for (const n of nodes) {
      if (n.op !== 'VAR' || !n.inputs.length) continue
      names.set(n.inputs[0], n.name)
      if (!outputs.has(n.outputs[0]) && n.initial == null) {
        aliases.set(n.outputs[0], n.inputs[0])
        attach(source.get(n.inputs[0]).id, n)
      }
    }
  }
  function port(s, name = '') {
    let signal = s
    for (let i = 0; aliases.has(signal); i++) {
      if (i >= aliases.size) throw new Error('Circular variable definition')
      signal = aliases.get(signal)
    }
    const n = source.get(signal)
    const title = n.definition != null ? definitions[n.definition].name : label(n)
    return { signal, name, rate: rates[signal], label: source.get(s).name || names.get(signal) || title }
  }
  function link(n, id, title) {
    const child = flat.instances.findIndex(v => v.parent === instance && v.call === n.id && v.definition === id)
    if (n.definition != null) {
      const peers = graph.nodes.filter(v => v.definition === id)
      if (peers.length > 1) title += ' [' + (peers.indexOf(n) + 1) + ']'
    }
    return { instance: child, title }
  }

  const items = []
  for (const n of nodes) {
    if (aliases.has(n.outputs[0])) continue
    const s = n.outputs[0]
    const input = inputs.has(s) || (n.capture && n.op !== 'SAMPLERATE')
    const output = !init && outputs.has(s)
    const control = input && (!blocks || instance === 1) && Object.hasOwn(values, n.name)
    const rate = rates[s] || (control ? 'control' : undefined)
    const item = {
      id: n.id, raw: n, label: label(n), rate,
      kind: input ? 'input' : output ? 'output' : n.op === 'DELAY1_EXPR' ? 'delay'
        : n.op === 'NUMBER' || n.op === 'SAMPLERATE' ? 'value' : n.op === 'VAR' ? 'var' : 'op',
      inputs: n.inputs.map(s => port(s)), outputs: n.outputs.map(s => port(s, names.get(s))),
      links: []
    }
    if (control) item.control = n.name
    if (output && blocks) item.outlet = graph.outputs.indexOf(s)
    if (n.definition != null) {
      const child = definitions[n.definition]
      const pins = producers(child.nodes)
      item.kind = 'block'
      item.label = child.name || 'block'
      item.links = [link(n, child.id, item.label)]
      item.inputs = n.inputs.map((s, i) => {
        const terminal = child.inputs[i]
        return { ...port(s, pins.get(terminal).name), terminal }
      })
      for (const p of item.inputs) {
        const node = source.get(p.signal)
        if (node.op === 'NUMBER') {
          p.literal = label(node)
          fixed.add(p.signal)
          attach(n.id, node)
        }
      }
      item.outputs.forEach((p, i) => { p.name ||= pins.get(child.outputs[i]).name })
      for (const s of captures(definitions, child))
        if (source.has(s) && source.get(s).op !== 'SAMPLERATE')
          item.inputs.push({ ...port(s, source.get(s).name), terminal: s })
    }
    if (n.branches) {
      item.kind = 'branch'
      item.links = n.branches.map((id, i) => link(n, id, i ? 'else' : 'then'))
      item.inputs[0].name = 'test'
      const used = new Set(n.branches.flatMap(id => [...captures(definitions, definitions[id])]))
      for (const s of used) item.inputs.push({ ...port(s, source.get(s).name), terminal: s })
    }
    if (n.initial != null) {
      const first = source.get(n.initial)
      if (blocks && first.op === 'NUMBER') {
        item.initial = label(first)
        fixed.add(n.initial)
        attach(n.id, first)
      } else item.inputs.push({ ...port(n.initial, '@'), initial: true })
    }
    if (['PLUS_EXPR', 'TIMES_EXPR'].includes(n.op) && blocks) {
      const priority = p => {
        const src = source.get(p.signal)
        if (src.op === 'DELAY1_EXPR') return 2
        return p.rate === 'audio' ? 0 : 1
      }
      item.inputs.sort((a, b) => priority(a) - priority(b))
    }
    if (n.op === 'IF_THEN_ELSE' && !blocks)
      item.inputs.forEach((p, i) => { p.name = i === 0 ? 'test' : i <= n.outputs.length ? 'then' : 'else' })
    // Collect names and literals from visible nodes outwards. Unused
    // aliases can form a cycle with no visible producer.
    const ids = related.get(n.id)
    if (ids) {
      for (const id of ids)
        for (const child of related.get(id) || []) ids.add(child)
      item.related = [...ids]
    }
    items.push(item)
  }
  if (init) {
    for (const [i, s] of graph.outputs.entries()) {
      const state = process.get(pair.state[i])
      const name = state.name || 'z⁻¹ #' + state.id
      items.push({ id: 'init' + i, raw: state, label: '@' + name, kind: 'output', inputs: [port(s)], outputs: [], links: [] })
    }
  }

  const used = new Set(items.flatMap(n => n.inputs.filter(p => !p.literal).map(p => p.signal)))
  return {
    items: items.filter(n => !fixed.has(n.outputs[0]?.signal) || used.has(n.outputs[0]?.signal)),
    graph, pair
  }
}
