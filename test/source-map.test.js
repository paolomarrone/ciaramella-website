import test from 'node:test'
import assert from 'node:assert/strict'
import { examples } from '../js/catalog.js'
import { graphs } from '../js/compiler.js'
import { diagram } from '../js/diagram.js'
import { sourceIndex } from '../js/source-map.js'

function view(model, stage, phase = 'process', instance = 1) {
  const { items } = diagram(model, { stage, phase, instance })
  const index = sourceIndex(model, stage, phase)
  const { files } = model.sourceMap
  return {
    items,
    text: node => index.locations(node).map(({ file, start, end }) => files[file].slice(start, end)),
    at(text, length = 0, file = model.filename) {
      const start = files[file].indexOf(text)
      assert.ok(start >= 0, text)
      return items.filter(index.match({ file, start, end: start + length }, [instance]))
    }
  }
}

test('caret, subexpression and feedback select different parts of a filter', () => {
  const term = '(1 - a) * delay1(y)'
  const model = graphs({ entry: 'lp', values: { a: 0.3 },
    code: 'y = lp(x, a) { y = a * x + ' + term + '; @y = 0; }' })
  for (const stage of ['blocks', 'flat', 'prepared', 'optimized']) {
    const { at, text } = view(model, stage)
    const [delay] = at('delay1')
    assert.equal(delay.kind, 'delay')
    assert.deepEqual(text(delay), ['delay1(y)'])
    assert.equal(at('a *')[0].control, 'a')
    assert.equal(at(' * x')[0].control, 'a')
    assert.deepEqual(at(term, term.length).map(n => n.label).sort(), ['1', 'a', 'y', 'z⁻¹', '×', '−'])
    assert.deepEqual(at('@y').map(n => n.label), ['y'])
  }
})

test('closed calls, flat instances and a shared control calculation', () => {
  const model = graphs(examples.rc_lowpass3)
  const blocks = view(model, 'blocks')
  assert.equal(blocks.at('pow').length, 3)
  assert.equal(blocks.at('rc_lowpass(a,').length, 1)
  const middle = blocks.at('rc_lowpass(a,')[0].links[0].instance
  const inside = view(model, 'blocks', 'process', middle)
  assert.equal(inside.at('pow')[0].label, 'pow')
  assert.equal(inside.at('fc =')[0].label, '×')
  const flat = view(model, 'flat')
  assert.equal(flat.at('pow').length, 3)
  assert.equal(flat.at('rc_lowpass(a,').filter(n => n.kind === 'delay').length, 1)
  const optimized = view(model, 'optimized')
  assert.equal(optimized.at('pow').length, 1)
  assert.deepEqual(optimized.text(optimized.at('pow')[0]), ['pow(10, 2 * cutoff)'])
  assert.equal(optimized.at('delay1', 0, '<wdf.crm>').length, 3)
  assert.ok(optimized.at('rc_lowpass(a,').some(n => n.label === 'pow'))
})

test('both spellings of a common expression point to the surviving node', () => {
  const model = graphs({ entry: 'main', values: {},
    code: 'y = main(x) { y = sin(x) + sin( x ); }' })
  const optimized = view(model, 'optimized')
  const [left] = optimized.at('sin(x)')
  const [right] = optimized.at('sin( x )')
  assert.equal(left, right)
  assert.deepEqual(optimized.text(left), ['sin(x)', 'sin( x )'])
})

test('an eliminated operation has no substitute and compiler-only nodes have no source', () => {
  const model = graphs({ entry: 'main', values: {},
    code: 'y = main(x, g) { y = if (g) { y = delay1(x * 1); } else { y = x; }; }' })
  const prepared = view(model, 'prepared')
  assert.equal(prepared.at('*')[0].label, '×')
  const merge = prepared.items.find(n => n.raw.origin == null)
  assert.deepEqual(prepared.text(merge), [])
  assert.deepEqual(view(model, 'optimized').at('*'), [])
})

test('matching uses the resolved file and normalized editor offsets', () => {
  const code = '# 🎧\r\ny = helper(x) { y = sin(x); }'
  const model = graphs({ entry: 'main', values: {}, files: { 'lib/file.crm': code },
    code: 'include "lib/file.crm"\r\ny = main(x) { y = helper(x) + sin(x); }' })
  const flat = view(model, 'flat')
  assert.equal(model.includes.get('lib/file.crm'), code)
  assert.equal(flat.at('sin')[0].raw.instance, 1)
  assert.equal(flat.at('sin', 0, 'lib/file.crm')[0].raw.instance, 2)
  assert.deepEqual(flat.at('#', 0, 'lib/file.crm'), [])
})

test('a folded sign and a literal on a port still select their visible owner', () => {
  const model = graphs({ entry: 'main', values: {},
    code: 'y = main(x) { y = mul(x, -3); } y = mul(x, k) { y = x*k; }' })
  const blocks = view(model, 'blocks')
  assert.deepEqual(blocks.at('3').map(n => n.label), ['mul'])
  assert.deepEqual(blocks.at('*').map(n => n.label), ['mul'])
  const flat = view(model, 'flat')
  assert.deepEqual(flat.at('*').map(n => n.label), ['×'])
})

test('only aliases with a visible producer belong to the diagram', () => {
  const model = graphs({ entry: 'main', values: {},
    code: 'y = main(x) { a = b; b = a; u = v; v = x; y = u; }' })
  const { at } = view(model, 'blocks')
  assert.deepEqual(at('a ='), [])
  assert.deepEqual(at('u =').map(n => n.label), ['x'])
  assert.deepEqual(at('v =').map(n => n.label), ['x'])
})
