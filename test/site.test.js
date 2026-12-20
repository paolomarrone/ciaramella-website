import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { examples, groups, playground } from '../js/catalog.js'
import { loopGroups, loops } from '../js/loops.js'
import { buildCommand, diagnostic, exportSettings, graphs, settings } from '../js/compiler.js'
import { measure } from '../js/analysis.js'
import { bounds, plotOptions, titles } from '../js/plot.js'
import { presets, sources } from '../js/vendor/examples.js'

function check(project) {
  const model = graphs(project)
  const program = model.processor()
  if (program.inputs) assert.ok(loops.has(project.input), 'Missing audio input for ' + project.entry)
  const plots = plotOptions(program)
  assert.ok(plots.includes(project.plot), project.entry + ' suggests ' + project.plot)
  const view = ['code', 'graph'].includes(project.plot) ? plots[0] : project.plot
  const series = measure(program, view, project.values)
  assert.equal(series.length, program.outputs)
  for (const channel of series) {
    const data = view === 'frequency' ? channel.magnitude : channel
    assert.ok(data.every(Number.isFinite), project.entry)
  }
  assert.ok(model.compile('C').some(file => file.name.endsWith('.c')))
  return program
}

test('the audio menu and credits cover each loop once', () => {
  const tracks = Object.values(loopGroups).flat()
  const files = readdirSync(new URL('../assets/audio/', import.meta.url)).filter(file => file.endsWith('.mp3'))
  assert.deepEqual(tracks.map(track => track.id + '.mp3').sort(), files.sort())
  for (const track of tracks) {
    assert.ok(track.title && track.artist && track.source && track.license[0] && track.license[1], track.id)
  }
})

test('each menu entry resolves to one source and the Playground contains the gallery', () => {
  const ids = Object.values(playground).flat()
  assert.equal(new Set(ids).size, ids.length)
  for (const id of Object.values(groups).flat()) assert.ok(ids.includes(id), id)
  for (const id of ids) {
    const { code, filename } = examples[id]
    assert.ok(code, filename)
    assert.equal(code, sources[filename])
  }
})

for (const project of Object.values(examples)) {
  test(project.title, () => {
    const program = check(project)
    const series = measure(program, program.inputs ? 'tone' : 'waveform', project.values)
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
      check({ code, entry: attr.entry, input: attr.input, values, plot: attr.plot || 'frequency' })
    }
  })
}

test('a suggested view never narrows or reorders the available measurements', () => {
  const plots = ['frequency', 'impulse', 'step', 'samples', 'tone', 'level', 'burst', 'envelope', 'spectrum', 'waveform']
  for (const id of ['rc_lowpass', 'fx_phaser', 'fx_comp', 'sample_hold']) {
    const program = graphs(examples[id]).processor()
    assert.deepEqual(plotOptions(program, true), plots)
    assert.deepEqual(plotOptions(program), [...plots, 'graph', 'code'])
  }
})

test('generators have no port for a test signal', () => {
  const generator = graphs(examples.saw).processor()
  assert.deepEqual(plotOptions(generator, true), ['spectrum', 'waveform'])
  assert.deepEqual(plotOptions(generator), ['spectrum', 'waveform', 'graph', 'code'])
})

test('Input/Output allows controls but requires audio input and no delays', () => {
  const amp = graphs(examples.amp).processor()
  assert.equal(titles.transfer, 'Input/Output')
  assert.ok(plotOptions(amp, true).includes('transfer'))
  assert.ok(plotOptions(amp).includes('transfer'))

  const generator = graphs({ entry: 'dc', code: 'y = dc(a) { y = a; }', values: { a: 1 } }).processor()
  assert.deepEqual(plotOptions(generator, true), ['spectrum', 'waveform'])
})

test('delays in subblocks or branches rule out a static Input/Output curve', () => {
  for (const project of [examples.stereo_amp, examples.sample_hold]) {
    const program = graphs(project).processor()
    for (const studio of [true, false]) {
      const plots = plotOptions(program, studio)
      assert.equal(plots[0], 'frequency')
      assert.ok(!plots.includes('transfer'))
    }
  }
})

test('plot and parameter changes follow the generated filter', () => {
  const program = graphs(examples.amp).processor()
  assert.ok(measure(program, 'frequency', { level: 0.5 })[0].magnitude.every(db => Math.abs(db) < 1e-6))
  const lowpass = graphs({ code: 'y = lp(x, a) { y = a*x + (1-a)*delay1(y); @y = 0; }',
    entry: 'lp', values: { a: 1 } }).processor()
  const [h] = measure(lowpass, 'impulse', { a: 0.1 })
  assert.deepEqual(h.slice(0, 3), Float32Array.of(0.1, 0.09, 0.081))
  const [{ magnitude }] = measure(lowpass, 'frequency', { a: 0.1 })
  const expected = hz => 20 * Math.log10(0.1 / Math.sqrt(1.81 - 1.8 * Math.cos(2 * Math.PI * hz / 48000)))
  const last = magnitude.length - 1
  for (const i of [0, last / 2, last])
    assert.ok(Math.abs(magnitude[i] - expected(20 * 1000 ** (i / last))) < 1e-5)
})

test('tone plots measure one RMS level per cycle', () => {
  const amp = graphs(examples.amp).processor()
  for (const view of ['level', 'burst']) {
    const [db] = measure(amp, view, { level: 0.5 })
    assert.equal(db.length, 300)
    for (const [i, value] of db.entries()) {
      const amplitude = view === 'level' ? 1 : i >= 60 && i < 180 ? 0.5 : 0.01
      assert.ok(Math.abs(value - 20 * Math.log10(amplitude / Math.SQRT2)) < 1e-5)
    }
  }
  const phaser = examples.fx_phaser
  const [sweep] = measure(graphs(phaser).processor(), phaser.plot, phaser.values)
  assert.ok(Math.max(...sweep) - Math.min(...sweep) > 20)
})

test('the rate reducer holds each sample for the selected period', () => {
  const program = graphs(examples.sample_hold).processor()
  const run = (period, bypass) => measure(program, 'samples', { period, bypass })[0]
  const ramp = run(16, 1)
  assert.equal(ramp[0], -1)
  assert.equal(ramp.at(-1), 1)
  for (const period of [1, 7, 16, 64])
    assert.deepEqual(run(period, 0), ramp.map((_, i) => ramp[i - i % period]))
})

test('the RC stages and RL split share a logarithmic cutoff', () => {
  const rc = graphs(examples.rc_lowpass).processor()
  const triple = graphs(examples.rc_lowpass3).processor()
  const rl = graphs(examples.rl_split).processor()
  for (const [cutoff, hz] of [[0, 80], [0.5, 800], [1, 8000]]) {
    const [low, high] = measure(rl, 'impulse', { cutoff })
    assert.ok(low.every((v, i) => Math.abs(v + high[i] - Number(i === 0)) < 1e-6))
    const [{ magnitude: single }] = measure(rc, 'frequency', { cutoff })
    const [{ magnitude: cascade }] = measure(triple, 'frequency', { cutoff })
    const digital = 48000 / Math.PI * Math.atan(Math.PI * hz / 48000)
    const bin = Math.round(Math.log10(digital / 20) * (single.length - 1) / 3)
    assert.ok(Math.abs(single[bin] + 3.01) < 0.1)
    assert.ok(Math.abs(cascade[bin] - 3 * single[bin]) < 0.001)
    assert.ok(Math.abs(measure(rl, 'frequency', { cutoff })[0].magnitude[bin] - single[bin]) < 0.001)
  }
})

test('the Playground resolves sibling files from the active tab and exports every target', () => {
  const project = {
    filename: 'parts/main.crm', entry: 'main', values: {},
    code: 'include "custom.crm"\ny = main(x) { y = twice(x); }',
    files: { 'parts/custom.crm': 'y = twice(x) { y = x * 2; }' }
  }
  const model = graphs(project)
  assert.deepEqual([...model.includes], Object.entries(project.files))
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
  assert.deepEqual([...model.includes.keys()], ['lib/più #1.crm'])
})

test('saved synth and dynamics tabs still export their includes under the original paths', () => {
  for (const [id, file] of [['synth_simple', 'synth.crm'], ['fx_comp', 'dynamics.crm']]) {
    const project = examples[id]
    const filename = `brickworks/${id}/${id}.crm`
    const code = project.code.replace(`"${file}"`, `"../${file}"`)
    const model = graphs({ ...project, filename, code })
    assert.deepEqual([...model.includes.keys()], ['brickworks/' + file])
    assert.equal(model.processor().outputs, 1)
  }
})

test('saved patches can run either the edited demo or the included model', () => {
  const models = {
    auto_wah: 'fx_wah', clipper: 'diode_clipper',
    sidechain: 'fx_comp', spring: 'mass_spring_damper'
  }
  for (const [entry, model] of Object.entries(models)) {
    const file = examples[entry].filename
    const project = {
      filename: `patches/${entry}.crm`, entry, values: {},
      code: `include "../${file}"\ny = ${entry}(x) { y = x * 2; }`
    }
    const patch = graphs(project)
    assert.ok(patch.includes.has(file))
    assert.equal(measure(patch.processor(), 'impulse', {})[0][0], 2)
    const original = graphs({ ...project, entry: model, values: presets[model].values })
    assert.equal(original.processor().inputs, 1)
  }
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

test('compiler settings separate controls from other initial inputs', () => {
  const project = {
    code: 'include <local.crm>\ny = main(x,a) {\n v = gain(x,a)\n @v = x\n y = delay1(v)\n}',
    files: { 'lib/local.crm': 'y = gain(x,g) { y = tan(g*x); }' },
    ...settings({ entry: 'main', controls: 'a', initial: 'a=0.25, x=2', includePaths: 'missing, ./lib', optimizations: 'none' })
  }
  const preview = graphs(project)
  assert.deepEqual([...preview.includes], Object.entries(project.files))
  assert.deepEqual(project.optimizations, [])
  assert.equal(preview.processor().inputs, 1)
  const [impulse] = measure(preview.processor(), 'impulse', project.values)
  assert.equal(impulse[0], 2)
  assert.equal(impulse[1], Math.fround(Math.tan(0.25)))

  const code = graphs(project, exportSettings('tan=bw_tanf', 'bw_math.h')).compile('C')
  const source = code.find(file => file.name === 'main.c').str
  assert.match(source, /#include <bw_math.h>/)
  assert.match(source, /bw_tanf\(/)
  assert.match(preview.processor().source, /Math.tan\(/)
})

test('build commands follow the current knob values and omit default options', () => {
  const project = { entry: 'main', filename: '-test.crm', values: {} }
  assert.equal(buildCommand(project, 'js'), 'zampogna -i main -t js ./-test.crm')
  project.values.gain = 0.75
  assert.equal(buildCommand(project, 'C'), 'zampogna -i main -t C -c gain -V gain=0.75 ./-test.crm')
})

test('build commands preserve paths, non-control inputs and target options', () => {
  const project = {
    filename: "src/l'onda $1.crm",
    ...settings({ entry: 'main', controls: 'a, b', initial: 'x=-0, a=0.25',
      includePaths: 'local filters, lib', optimizations: 'none', debug: true })
  }
  const options = exportSettings('tan=custom::tan', 'one.h, two files.h')
  assert.equal(buildCommand(project, 'cpp', options),
    "zampogna -i main -t cpp -c a,b -V x=-0,a=0.25,b=0 -I 'local filters' -I lib -O none " +
    "-B tan=custom::tan -H 'one.h,two files.h' -d true 'src/l'\\''onda $1.crm'")
  project.optimizations = ['foldConstants', 'cse']
  assert.match(buildCommand(project, 'js'), / -O foldConstants,cse -d true /)
})

test('the optimized graph follows the compilation passes', () => {
  const options = { entry: 'rc_lowpass3', controls: 'cutoff', initial: '', includePaths: '' }
  const model = optimizations => graphs({ ...examples.rc_lowpass3, ...settings({ ...options, optimizations }) })
  const count = passes => model(passes).inspect().optimized.process.nodes.length
  assert.ok(count('none') > count('foldConstants, cse'))
  assert.ok(count('none') > count('all'))
  assert.throws(() => model('typo').processor(), /Unknown optimization/)
  assert.throws(() => settings({ ...options, initial: 'cutoff=' }), /name=value/)
  assert.throws(() => exportSettings('tan=f, tan=g', ''), /Duplicate/)
})

test('plot bounds follow the response without rounding to 6 dB or powers of two', () => {
  const low = db => bounds('magnitude', [[0, db]])[2]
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
    const [, , low, high] = bounds('magnitude', [[-140, peak]])
    assert.ok(low <= peak && peak <= high)
    assert.ok(high - low <= 72)
  }
})
