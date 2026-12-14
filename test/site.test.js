import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { examples, groups } from '../js/catalog.js'
import { diagnostic, graphs } from '../js/compiler.js'
import { measure } from '../js/analysis.js'
import { bounds } from '../js/plot.js'
import { sources } from '../js/vendor/examples.js'

function check(project) {
  const model = graphs(project)
  const program = model.processor()
  const series = measure(program, project.plot === 'code' ? 'waveform' : project.plot, project.values)
  assert.equal(series.length, program.outputs)
  for (const channel of series) assert.ok(channel.every(Number.isFinite), project.entry)
  assert.ok(model.compile('C').some(file => file.name.endsWith('.c')))
  return program
}

test('the menu covers the snapshot and lists each entry once', () => {
  const projects = Object.values(groups).flat().map(id => examples[id])
  assert.equal(new Set(projects.map(p => p.entry)).size, projects.length)
  const files = [...new Set(projects.map(p => p.filename))]
  const entries = Object.keys(sources).filter(name => name.split('/').length === 3)
  assert.deepEqual(files.sort(), entries.sort())
})

for (const project of Object.values(examples)) {
  test(project.title, () => {
    const program = check(project)
    const series = measure(program, 'waveform', project.values)
    assert.ok(series.some(s => s.some(v => v !== 0)), 'silent initial settings')
  })
}

for (const page of ['index', 'learn', 'library', 'reference']) {
  test('embedded examples in ' + page, () => {
    const html = readFileSync(new URL('../' + page + '.html', import.meta.url), 'utf8')
    const demos = [...html.matchAll(/<ciaramella-example ([^>]+)>([\s\S]*?)<\/ciaramella-example>/g)]
    assert.ok(demos.length)
    for (const [, attributes, text] of demos) {
      const attr = Object.fromEntries([...attributes.matchAll(/(\w+)="([^"]*)"/g)].map(([, k, v]) => [k, v]))
      if (attr.example) {
        assert.ok(Object.hasOwn(examples, attr.example))
        continue
      }
      const code = text.trim().replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
      const values = {}
      for (const pair of attr.values?.split(',') || []) {
        const [key, value] = pair.split('=')
        values[key] = Number(value)
      }
      check({ code, entry: attr.entry, values, plot: attr.plot || 'frequency' })
    }
  })
}

test('plot and parameter changes follow the generated filter', () => {
  const program = graphs(examples.amp).processor()
  assert.ok(measure(program, 'frequency', { level: 0.5 })[0].every(db => Math.abs(db) < 1e-6))
  const lowpass = graphs({ code: 'y = lp(x, a) { y = a*x + (1-a)*delay1(y); @y = 0; }',
    entry: 'lp', values: { a: 1 } }).processor()
  const [h] = measure(lowpass, 'impulse', { a: 0.1 })
  assert.deepEqual(h.slice(0, 3), Float32Array.of(0.1, 0.09, 0.081))
  const [response] = measure(lowpass, 'frequency', { a: 0.1 })
  const expected = hz => 20 * Math.log10(0.1 / Math.sqrt(1.81 - 1.8 * Math.cos(2 * Math.PI * hz / 48000)))
  for (const i of [0, 100, 320])
    assert.ok(Math.abs(response[i] - expected(20 * 1000 ** (i / 320))) < 1e-5)
})

test('the Playground resolves sibling files from the active tab and exports every target', () => {
  const project = {
    filename: 'parts/main.crm', entry: 'main', values: {},
    code: 'include "custom.crm"\ny = main(x) { y = twice(x); }',
    files: { 'parts/custom.crm': 'y = twice(x) { y = x * 2; }' }
  }
  const model = graphs(project)
  assert.deepEqual([...model.includes], ['parts/custom.crm'])
  assert.equal(measure(model.processor(), 'impulse', {})[0][0], 2)
  for (const target of ['C', 'cpp', 'js', 'd', 'MATLAB', 'tibia', 'VST2'])
    assert.ok(model.compile(target).every(f => f.name && f.str.length))
})

test('local includes preserve the spelling of tab names', () => {
  const model = graphs({
    filename: 'src/main.crm', entry: 'main', values: {},
    code: 'include "../lib/./più #1.crm"\ny = main(x) { y = twice(x); }',
    files: { 'lib/più #1.crm': 'y = twice(x) { y = x + x; }' }
  })
  assert.deepEqual([...model.includes], ['lib/più #1.crm'])
})

test('diagnostics point to the source file that failed to parse', () => {
  const project = {
    filename: 'main.crm', entry: 'main', values: {},
    code: 'include "gain.crm"\ny = main(x) { y = gain(x); }',
    files: { 'gain.crm': 'y = gain(x) {\n y == x\n}' }
  }
  assert.throws(() => graphs(project), e => {
    assert.deepEqual(diagnostic(e), {
      message: 'Unexpected "=="', location: { file: 'gain.crm', line: 2 }
    })
    return true
  })
})

test('missing names omit the compiler scope dump and do not invent a line', () => {
  assert.throws(() => graphs({ code: 'y = main(x) { y = z; }', entry: 'main', values: {} }), e => {
    assert.deepEqual(diagnostic(e), { message: 'ID not found: z' })
    return true
  })
})

test('plot bounds follow the response without rounding to 6 dB or powers of two', () => {
  const low = db => bounds('frequency', [[0, db]])[2]
  assert.ok(Math.abs(low(-18.01) - low(-17.99)) < 0.03)
  const impulse = new Float32Array(512)
  impulse[0] = 1
  impulse[72] = 0.1
  assert.equal(bounds('impulse', [impulse])[1], 72)
  impulse[73] = 0.1
  assert.equal(bounds('impulse', [impulse])[1], 73)
  assert.deepEqual(bounds('impulse', [impulse.fill(0)]), [0, 32, 0, 1])
})

test('auto scale keeps even a silent frequency response visible', () => {
  for (const peak of [-140, -90, -60, 0, 12]) {
    const [, , low, high] = bounds('frequency', [[-140, peak]])
    assert.ok(low <= peak && peak <= high)
    assert.ok(high - low <= 72)
  }
})
