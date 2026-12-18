import test from 'node:test'
import assert from 'node:assert/strict'
import { examples } from '../js/catalog.js'
import { graphs } from '../js/compiler.js'
import { diagram } from '../js/diagram.js'
import { expand, layout, overview } from '../js/layout.js'
import { svg } from '../js/components/graph-svg.js'

test('the feedback wire returns to the delay without duplicating the output', () => {
  const model = graphs({ entry: 'lp', values: { a: 0.1 },
    code: 'y = lp(x, a) { y = a*x + (1-a)*delay1(y); @y = 0; }' })
  const { items } = diagram(model)
  const scene = layout(items)
  const returns = scene.edges.filter(e => e.back)
  assert.equal(returns.length, 1)
  assert.equal(returns[0].from.initial, '0')
  assert.equal(returns[0].to.kind, 'delay')
  assert.equal(items.find(n => n.control === 'a').rate, 'control')
  assert.deepEqual(scene, layout(items))
})

test('the EQ feedback from z2 stays near the subtractor in the flat graph', () => {
  const { items } = diagram(graphs(examples.eq3), { stage: 'flat' })
  const { edges } = layout(items)
  const loop = edges.find(e => e.back && e.from.label === 'z2' && e.to.label === '−')
  const y = loop.points[2][1]
  assert.ok(Math.abs(y - loop.points[0][1]) < loop.to.h)
  assert.ok(Math.abs(y - loop.points.at(-1)[1]) < loop.to.h)
})

test('each call has its own ports, rates and state before and after CSE', () => {
  const model = graphs(examples.rc_lowpass3)
  const { items } = diagram(model)
  const stages = items.filter(n => n.label === 'rc_lowpass')
  const ids = stages.map(n => n.links[0].instance)
  assert.equal(new Set(ids).size, 3)
  for (const n of stages) {
    assert.deepEqual(n.inputs.map(p => p.rate), ['audio', 'control'])
    assert.equal(n.outputs[0].rate, 'audio')
  }
  const circuit = diagram(model, { instance: ids[1] })
  const compact = overview(circuit.items)
  const r = compact.nodes.find(n => n.label === 'R')
  assert.ok(r.prefix)
  assert.ok(overview(circuit.items, r.id).nodes.some(n => n.label === 'cutoff'))
  const shared = diagram(model, { stage: 'optimized' }).graph
  const unshared = graphs({ ...examples.rc_lowpass3, optimizations: { cse: false } })
  const full = diagram(unshared, { stage: 'optimized' }).graph
  assert.ok(shared.nodes.length < full.nodes.length)
  for (const graph of [full, shared]) {
    assert.equal(graph.nodes.filter(n => n.op === 'DELAY1_EXPR').length, 3)
    assert.equal(graph.schedule.length, graph.nodes.length)
  }
})

test('a nested branch can read an outer variable and a delayed local', () => {
  const model = graphs(examples.sample_hold)
  const arms = instance => diagram(model, { instance }).items.find(n => n.kind === 'branch').links
  const [yes, no] = arms(arms(1)[0].instance)
  const captures = link => diagram(model, link).items.filter(n => n.raw.capture).map(n => n.label)
  assert.deepEqual(captures(yes), ['period', 'x'])
  assert.deepEqual(captures(no), ['left', 'previous'])
  assert.match(svg(layout(diagram(model).items)), /&lt;/)
})

test('opening a stage keeps both neighbouring calls and binds its own pins', () => {
  const model = graphs(examples.rc_lowpass3)
  const parent = overview(diagram(model).items)
  const middle = parent.items.filter(n => n.kind === 'block')[1]
  const child = layout(diagram(model, middle.links[0]).items, null, Infinity, middle)
  const scene = expand(parent, child)
  const frame = scene.nodes.find(n => n.inside)
  assert.equal(frame.id, middle.id)
  assert.equal(scene.nodes.filter(n => n.inside).length, 1)
  assert.deepEqual(scene.nodes.map(n => n.id), parent.nodes.map(n => n.id))
  assert.deepEqual(scene.edges.map(e => e.input.signal), parent.edges.map(e => e.input.signal))
  assert.ok(frame.w > child.width && frame.h > child.height)
  for (const n of child.nodes) {
    if (n.kind === 'input') assert.equal(frame.inputs[n.inlet].end, frame.innerX + n.x)
    if (n.kind === 'output') assert.equal(frame.outputs[n.outlet].end, frame.innerX + n.x + n.w)
  }
  assert.ok(!parent.nodes.some(n => n.inside))
  checkLayout(scene)
})

test('nested calls keep literal arguments and line up with their outer terminals', () => {
  const model = graphs(examples.eq3)
  const eq = overview(diagram(model).items)
  const peak = eq.items.find(n => n.label === 'peak')
  const band = overview(diagram(model, peak.links[0]).items, null, peak)
  assert.ok(band.nodes.some(n => n.kind === 'value' && n.label === 'fc 1000'))
  const bp = band.items.find(n => n.label === 'bp2')
  const filter = overview(diagram(model, bp.links[0]).items, null, bp)
  const outer = expand(eq, expand(band, filter))
  const frame = outer.nodes.find(n => n.inside)
  assert.ok(frame.inside.nodes.some(n => n.inside === filter))
  for (const n of frame.inside.nodes) {
    if (n.inlet != null) assert.equal(frame.inputs[n.inlet].dy, frame.innerY + n.y + n.h / 2)
    if (n.outlet != null) assert.equal(frame.outputs[n.outlet].dy, frame.innerY + n.y + n.h / 2)
  }
  checkLayout(outer)
  checkLayout(frame.inside)
})

test('init uses current control values without altering earlier snapshots', () => {
  const model = graphs({ ...examples.amp, values: { level: 0.25 } })
  const init = () => diagram(model, { stage: 'prepared', phase: 'init' })
  const first = init()
  model.values.level = 0.75
  const next = init()
  const level = d => d.graph.nodes.find(n => n.name === 'level').value
  assert.equal(level(first), 0.25)
  assert.equal(level(next), 0.75)
  assert.ok(next.items.some(n => n.label === '@level'))
})

function checkLayout(scene) {
  const { width, height, nodes, edges } = scene
  for (const n of nodes) {
    assert.ok(n.x >= 0 && n.x + n.w <= width + 1e-6)
    assert.ok(n.y >= 0 && n.y + n.h <= height)
  }
  for (const e of edges) {
    assert.equal(e.input.signal, e.output.signal)
    for (const [x, y] of e.points) assert.ok(x >= 0 && x <= width && y >= 0 && y <= height)
    if (!e.back) continue
    const [right, y] = e.points[2], [left] = e.points[3]
    for (const n of nodes)
      assert.ok(n.x + n.w <= left || n.x >= right || n.y + n.h < y || n.y > y)
  }
}

function checkWires(scene) {
  for (const edge of scene.edges) {
    for (let i = 1; i < edge.points.length; i++) {
      const [a, b] = edge.points[i - 1], [x, y] = edge.points[i]
      assert.ok(a === x || b === y)
      for (const n of scene.nodes)
        assert.ok(Math.max(a, x) <= n.x || Math.min(a, x) >= n.x + n.w ||
          Math.max(b, y) <= n.y || Math.min(b, y) >= n.y + n.h, 'wire crosses ' + n.label)
    }
  }
}

function checkCall(parent, child) {
  const scene = expand(parent, child)
  checkWires(child)
  checkWires(scene)
  const frame = scene.nodes.find(n => n.inside)
  for (const n of child.nodes) {
    const y = frame.innerY + n.y + n.h / 2
    if (n.inlet != null) assert.equal(frame.inputs[n.inlet].dy, y)
    if (n.outlet != null) assert.equal(frame.outputs[n.outlet].dy, y)
  }
}

test('opening a four-port adaptor connects every pin before tracing an output', () => {
  for (const kind of ['series', 'parallel']) {
    const model = graphs(examples[kind + '_rlc'])
    const parent = overview(diagram(model).items)
    const call = parent.items.find(n => n.label === 'wdf_4port_' + kind)
    const { items } = diagram(model, call.links[0])
    const child = overview(items, null, call)
    const frame = expand(parent, child).nodes.find(n => n.inside)
    assert.equal(frame.inputs.length, 7)
    assert.equal(frame.outputs.length, 5)
    for (const port of [...frame.inputs, ...frame.outputs])
      assert.ok(Number.isFinite(port.end), port.name)
    const terminal = child.nodes.find(n => n.kind === 'output' && n.label === 'R0')
    assert.equal(terminal.traceId, items.find(n => n.label === 'R0').id)
    const trace = overview(items, terminal.traceId, call)
    assert.ok(trace.nodes.length < child.nodes.length)
  }
})

test('opening each call keeps wires clear and pins aligned', () => {
  for (const project of Object.values(examples)) {
    const model = graphs(project)
    for (let instance = 1; instance < model.flat.instances.length; instance++) {
      const parent = layout(diagram(model, { instance }).items)
      checkLayout(parent)
      checkWires(parent)
      for (const caller of parent.items) {
        for (const link of caller.links) {
          assert.ok(model.flat.instances[link.instance], project.entry)
          const { items } = diagram(model, link)
          checkCall(parent, overview(items, null, caller))
        }
      }
    }
  }
})

test('flat, prepared and optimized graphs fit their bounds, including init', () => {
  for (const project of Object.values(examples)) {
    const model = graphs(project)
    for (const stage of ['flat', 'prepared', 'optimized']) {
      for (const phase of stage === 'flat' ? ['process'] : ['init', 'process']) {
        const { items } = diagram(model, { stage, phase })
        checkLayout(overview(items))
        checkLayout(layout(items))
      }
    }
  }
})

test('two instances of one block can run at different rates', () => {
  const model = graphs({ entry: 'mix', values: { g: 0.1 }, code: `
    y = twice(x) { y = x + x; }
    y = mix(x, g) { y = twice(x) * twice(g); }` })
  const calls = diagram(model).items.filter(n => n.kind === 'block')
  assert.deepEqual(calls.map(n => n.rate), ['audio', 'control'])
  for (const n of calls) {
    const inner = diagram(model, n.links[0])
    assert.equal(inner.items.find(v => v.kind === 'input').rate, n.rate)
  }
})
