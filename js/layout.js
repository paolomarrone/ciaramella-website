// Lay out the signal path backwards from its outputs. A long wire occupies a
// lane in each column it crosses, just like a block with zero width.
function ports(node) {
  if (node.inside) return frame(node)
  const box = node.kind === 'block' || node.kind === 'branch'
  const fixed = node.inputs.filter(p => p.literal)
  const rows = fixed.length > 4 ? node.inputs.filter(p => !p.literal) : node.inputs
  const lines = Math.max(1, rows.length, node.outputs.length)
  const width = Math.ceil(node.label.length * 8.5)
  if (box) {
    const left = Math.max(0, ...rows.map(p => p.name.length + (p.literal ? p.literal.length + 2 : 0)))
    const right = Math.max(0, ...node.outputs.map(p => p.name?.length || 0))
    node.hidden = node.inputs.length - rows.length
    node.w = Math.max(98, width + 26, (left + right) * 7.3 + 40)
    node.h = 42 + lines * 21 + (node.hidden ? 22 : 0) + (node.kind === 'branch' ? 29 : 0)
  } else {
    node.w = Math.max(44, width + 28, node.control ? width + 76 : 0,
      node.prefix ? width + 46 : 0, node.initial && !node.prefix ? width + node.initial.length * 7 + 50 : 0)
    node.h = Math.max(34, 12 + lines * 15, node.kind === 'op' ? 42 : 0, node.control ? 38 : 0)
  }
  for (const list of [rows, node.outputs])
    list.forEach((p, i) => { p.dy = box ? 48 + i * 21 : node.h / 2 + (i - (list.length - 1) / 2) * 15 })
  node.rows = rows
}

// An open call still occupies one rectangle in its parent. Its pins follow
// the terminals inside, even if the child uses a different port order.
function frame(node) {
  const { nodes, width, height } = node.inside
  const top = 50
  node.rows = node.inputs.filter(p => !p.literal)
  node.w = Math.max(184, width + 48)
  node.innerX = (node.w - width) / 2
  node.innerY = top
  if (node.kind === 'branch') node.inputs[0].dy = 16
  for (const n of nodes) {
    if (n.inlet != null) {
      const p = node.inputs[n.inlet]
      p.dy = top + n.y + n.h / 2
      p.end = node.innerX + n.x
    }
    if (n.outlet != null) {
      const p = node.outputs[n.outlet]
      p.dy = top + n.y + n.h / 2
      p.end = node.innerX + n.x + n.w
    }
  }
  // A trace or an inactive arm can omit part of the call's interface.
  node.h = top + height + 18
  for (const p of [...node.rows, ...node.outputs]) {
    if (p.dy != null) continue
    p.dy = node.h + 9
    node.h += 23
  }
}

// Find a clear horizontal run above or below the loop. Only the columns
// between its two ports matter, including their wires and earlier returns.
function feedbackY({ from, output, to, input }, occupied) {
  const rows = []
  for (let r = from.rank; r <= to.rank; r++) rows.push(...occupied[r])
  rows.sort((a, b) => a.y - b.y)

  const a = from.y + output.dy, b = to.y + input.dy
  const top = Math.min(a, b), bottom = Math.max(a, b)
  let end = -Infinity, above = -Infinity, below = Infinity
  for (const row of rows) {
    const gap = row.y - end
    if (gap >= 15) {
      const pad = Math.min(19, gap / 2)
      if (row.y <= top) above = row.y - pad
      if (end >= bottom) {
        below = end + pad
        break
      }
    }
    end = Math.max(end, row.y + row.h)
  }
  if (below === Infinity) below = end + 19
  return top - above < below - bottom ? above : below
}

// A trace has a navigable cut at its upstream boundary. No signal disappears
// silently. Each cut keeps the original producer and output port.
export function layout(items, focus, depth = Infinity, caller) {
  const bySignal = new Map()
  const byId = new Map()
  for (const item of items) {
    const node = { ...item, inputs: item.inputs.map(p => ({ ...p })), outputs: item.outputs.map(p => ({ ...p })) }
    if (caller && node.kind === 'input') {
      const index = caller.inputs.findIndex(p => p.terminal === node.outputs[0].signal)
      const port = caller.inputs[index]
      if (port?.literal) {
        node.label += ' ' + port.literal
        node.kind = 'value'
      } else if (port) node.inlet = index
    }
    byId.set(node.id, node)
    for (const p of node.outputs) bySignal.set(p.signal, node)
  }
  const roots = byId.has(focus) ? [byId.get(focus)] : [...byId.values()].filter(n => n.kind === 'output')
  const visible = new Set(roots)
  for (const n of visible) {
    n.depth ??= 0
    // Keep the circuit together. Named parameter calculations can be traced separately.
    const parameter = n.kind === 'op' && n.outputs[0]?.name && n.rate !== 'audio'
    if ((n.depth >= depth || (parameter && focus == null && depth < Infinity)) && n.inputs.some(p => !p.literal)) {
      if (n.kind === 'op' && n.outputs[0]?.name) n.label = n.outputs[0].name
      n.prefix = true
      n.inputs = []
      n.kind = 'more'
      continue
    }
    for (const p of n.inputs) {
      if (p.literal) continue
      const input = bySignal.get(p.signal)
      if (visible.has(input)) continue
      visible.add(input)
      input.depth = n.depth + 1
    }
  }
  if (depth === Infinity && focus == null)
    for (const n of byId.values()) visible.add(n)

  const edges = [], order = [], active = new Set()
  function visit(n) {
    if (n.incoming) return
    n.rank = 0
    n.incoming = []
    ports(n)
    active.add(n)
    for (const input of n.inputs) {
      if (input.literal) continue
      const from = bySignal.get(input.signal)
      const output = from.outputs.find(p => p.signal === input.signal)
      output.connected = true
      const edge = { from, output, to: n, input, back: active.has(from) }
      edges.push(edge)
      if (edge.back) continue
      n.incoming.push(edge)
      visit(from)
    }
    active.delete(n)
    order.push(n)
  }
  for (const n of visible) visit(n)
  for (const n of order.reverse())
    for (const edge of n.incoming) edge.from.rank = Math.max(edge.from.rank, n.rank + 1)

  if (caller) {
    // Keep an entry clear on the left. An output used internally also
    // needs a terminal on the right, beyond its last local consumer.
    const left = Math.max(0, ...order.map(n => n.rank))
    for (const n of visible) {
      if (n.inlet != null) n.rank = left
      if (n.outlet == null || !n.rank) continue
      const terminal = { id: 'out' + n.id, traceId: n.id, kind: 'output', label: n.label, rate: n.rate,
        outlet: n.outlet, inputs: [{ ...n.outputs[0] }], outputs: [], links: [] }
      n.kind = 'var'
      delete n.outlet
      visit(terminal)
      visible.add(terminal)
    }
  }

  const columns = []
  function column(i) {
    return columns[i] ??= { nodes: [], w: 0, tracks: [] }
  }
  function place(n) {
    if (n.placed) return
    n.placed = true
    const col = column(n.rank)
    col.nodes.push(n)
    col.w = Math.max(col.w, n.w)
    for (const edge of n.incoming) {
      const { from, output } = edge
      edge.lanes = []
      for (let r = n.rank + 1; r < from.rank; r++) {
        const lanes = output.lanes ??= new Map()
        if (!lanes.has(r)) {
          const lane = { h: 2, w: 0, rank: r }
          column(r).nodes.push(lane)
          lanes.set(r, lane)
        }
        edge.lanes.push(lanes.get(r))
      }
      place(from)
    }
  }
  for (const n of visible) place(n)

  // Keep the first path straight. Fan the remaining inputs out beneath it.
  for (const { nodes } of columns) {
    let bottom = 0
    for (const n of nodes) {
      n.y = Math.max(bottom, n.align || 0)
      bottom = n.y + n.h + (n.placed ? 23 : 12)
      for (const edge of n.incoming || []) {
        const y = n.y + edge.input.dy
        for (const lane of edge.lanes) lane.align ??= y
        edge.from.align ??= y - edge.output.dy
      }
    }
  }
  for (const { nodes } of columns.slice().reverse()) {
    let bottom = 0
    for (const n of nodes) {
      const edge = n.incoming?.[0]
      if (edge) n.y = Math.max(bottom, edge.from.y + edge.output.dy - edge.input.dy)
      else n.y = Math.max(bottom, n.y)
      bottom = n.y + n.h + (n.placed ? 23 : 12)
    }
  }

  // Allocate non-overlapping vertical tracks in the gaps between columns.
  let top = columns.length ? Infinity : 0, height = 0
  for (const { nodes } of columns) {
    top = Math.min(top, nodes[0].y)
    const last = nodes.at(-1)
    height = Math.max(height, last.y + last.h)
  }
  function track(i, a, b, signal) {
    const tracks = column(i).tracks
    const lo = Math.min(a, b), hi = Math.max(a, b)
    let t = tracks.findIndex(group => group.every(w => w.signal === signal || w.hi + 7 < lo || w.lo - 7 > hi))
    if (t < 0) t = tracks.push([]) - 1
    tracks[t].push({ lo, hi, signal })
    return t
  }
  const occupied = columns.map(col => col.nodes.slice())
  function step(edge, rank, a, b) {
    if (a === b) return
    edge.steps.push({ rank, y: b, track: track(rank, a, b, edge.input.signal) })
    // Both horizontal segments reach into the gap between the columns.
    occupied[rank - 1]?.push({ y: a, h: 0 })
    occupied[rank]?.push({ y: b, h: 0 })
  }
  const returns = []
  for (const edge of edges) {
    const { from, output, to, input } = edge
    edge.steps = []
    if (edge.back) {
      returns.push(edge)
      occupied[from.rank - 1]?.push({ y: from.y + output.dy, h: 0 })
      occupied[to.rank + 1]?.push({ y: to.y + input.dy, h: 0 })
      continue
    }
    let y = from.y + output.dy
    for (const lane of edge.lanes.reverse()) {
      step(edge, lane.rank + 1, y, lane.y)
      y = lane.y
    }
    step(edge, to.rank + 1, y, to.y + input.dy)
  }
  // Give short loops first choice of the nearby gaps.
  const span = e => e.to.rank - e.from.rank
  returns.sort((a, b) => span(a) - span(b))
  for (const e of returns) {
    const y = feedbackY(e, occupied)
    top = Math.min(top, y - 4)
    height = Math.max(height, y + 4)
    for (let r = e.from.rank - 1; r <= e.to.rank + 1; r++) occupied[r]?.push({ y: y - 4, h: 8 })
    e.returnY = y
  }
  returns.sort((a, b) => (b.to.y + b.input.dy) - (a.to.y + a.input.dy))
  for (const e of returns)
    step(e, e.from.rank, e.from.y + e.output.dy, e.returnY)
  for (const e of returns.reverse())
    step(e, e.to.rank + 1, e.returnY, e.to.y + e.input.dy)

  let x = 0
  for (const col of columns.reverse()) {
    for (const n of col.nodes) {
      n.x = x + (col.w - n.w) / 2
      n.y -= top
    }
    x += col.w
    col.start = x + 20
    x += 40 + Math.max(0, col.tracks.length - 1) * 10
  }
  columns.reverse()
  let width = Math.max(0, x - 40)
  for (const edge of edges) {
    const { from, output, to, input } = edge
    const points = [[from.x + from.w, from.y + output.dy]]
    for (const step of edge.steps) {
      const col = columns[step.rank]
      const x = col.start + 10 * step.track
      width = Math.max(width, x)
      points.push([x, points.at(-1)[1]], [x, step.y - top])
    }
    points.push([to.x, to.y + input.dy])
    edge.points = points
  }
  return { nodes: [...visible], edges, width, height: height - top, items, focus, depth, caller }
}

// Reuse the parent's cut. Enlarging a node must never hide its neighbours.
export function expand(parent, child) {
  const items = parent.items.map(n => n.id === child.caller.id ? { ...n, inside: child } : n)
  return layout(items, parent.focus, parent.depth, parent.caller)
}

// Bound the first view of a large graph by both fan-in and path length.
export function overview(items, focus, caller) {
  // An open block must connect its parent's pins unless tracing a specific signal.
  if (caller && focus == null) return layout(items, null, Infinity, caller)
  let depth = items.length > 20 ? 7 : Infinity
  let scene = layout(items, focus, depth, caller)
  while (depth > 2 && (scene.width > 1180 || scene.height > 650)) {
    depth = Math.min(6, depth - 1)
    scene = layout(items, focus, depth, caller)
  }
  return scene
}
