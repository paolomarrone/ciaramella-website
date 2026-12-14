import { sources } from './vendor/examples.js'

// Ranges are local to the demo. Ciaramella controls have no implied units.
const db = [-18, 18, 0.1, 'dB']
const hz = [30, 12000, 1, 'Hz']
const q = [0.2, 8, 0.01]
const toggle = [0, 1, 1]
const percent = [0, 100, 1, '%']
const gate = { gate: toggle }
const times = { threshold: [-60, 0, 1, 'dB'], ratio: [1, 20, 0.1], attack: [1, 100, 1, 'ms'], release: [1, 500, 1, 'ms'] }
const peaks = { ls_cutoff: 120, ls_gain: 6, ls_q: 0.7, peak_cutoff: 1000, peak_gain: -6, peak_bw: 1, hs_cutoff: 8000, hs_gain: 3, hs_q: 0.7 }
const resonator = { frequency: 0.35, q: 0.5 }

export const examples = {}
function add(group, id, title, values, plot = 'frequency', ranges = {}, input = 'drums', entry = id) {
  const filename = `${group}/${id}/${id}.crm`
  examples[id] = { filename, group, title, entry, values, plot, ranges, input, code: sources[filename] }
}

add('basic', 'amp', 'Amplifier', { level: 0.5 }, 'waveform')
add('basic', 'stereo_amp', 'Stereo balance', { level: 0.5, position: 0.5 }, 'waveform')
add('basic', 'sample_hold', 'Sample and hold', { bypass: 0 }, 'samples', { bypass: toggle })
add('filters', 'eq3', 'Three-band EQ', { bass: 6, mid: -3, treble: 3, trim: 0 }, 'frequency',
  { bass: db, mid: db, treble: db, trim: db })
add('filters', 'regalia', 'Regalia EQ', { low: 0.5, high: 0.5, peak: 0.75 })
add('synth', 'saw', 'Sawtooth', { enable: 1, frequency: 0.35, antialias: 1 }, 'waveform',
  { enable: toggle, antialias: toggle })
add('brickworks', 'synth_simple', 'Simple lead', { key: 0.5, gate: 1, tone: 0.5 }, 'waveform', gate, '', 'simple_lead')
add('brickworks', 'synth_mono', 'Mono bass', { key: 0.5, gate: 1, tone: 0.55, wheel: 0.25 }, 'waveform', gate, '', 'mono_bass')
add('brickworks', 'fx_phaser', 'Phaser', { rate: 1, amount: 2, center: 1000 }, 'waveform',
  { rate: [0, 8, 0.01, 'Hz'], amount: [0, 4, 0.01, 'oct'], center: hz }, 'arp')
add('brickworks', 'fx_cab', 'Cabinet', { cutoff_low: 50, cutoff_high: 50, tone: 50 }, 'frequency',
  { cutoff_low: percent, cutoff_high: percent, tone: percent }, 'bass')
add('brickworks', 'fx_eq_3band', 'Parametric EQ', peaks, 'frequency',
  { ls_cutoff: hz, ls_gain: db, ls_q: q, peak_cutoff: hz, peak_gain: db, peak_bw: [0.1, 4, 0.1, 'oct'],
    hs_cutoff: hz, hs_gain: db, hs_q: q })
add('brickworks', 'fx_comp', 'Compressor', { threshold: -26, ratio: 4, attack: 4, release: 120, gain: 3 },
  'waveform', { ...times, gain: db })
add('brickworks', 'fx_noise_gate', 'Noise gate', { threshold: -28, ratio: 4, attack: 2, release: 90 }, 'waveform', times)
add('wdf', 'rc_lowpass', 'RC lowpass', { cutoff: 0.5 })
examples.rc_lowpass3 = { ...examples.rc_lowpass, title: 'Three RC stages', entry: 'rc_lowpass3', values: { cutoff: 0.5, vol: 0.8 } }
add('wdf', 'rc_highpass', 'RC highpass', { cutoff: 0.5 })
add('wdf', 'rl_split', 'RL split', { cutoff: 0.5 })
add('wdf', 'allpass', 'First-order allpass', { cutoff: 0.5 }, 'impulse')
add('wdf', 'series_rlc', 'Series RLC', resonator)
add('wdf', 'parallel_rlc', 'Parallel RLC', resonator)
add('wdf', 'lc_ladder', 'LC ladder', { cutoff: 0.35 })
add('wdf', 'guitar_pickup', 'Guitar pickup', { tone: 0.5 }, 'frequency', {}, 'bass')
add('wdf', 'mass_spring_damper', 'Mass–spring–damper', { frequency: 0.2, damping: 0.3 }, 'impulse')

export const groups = {
  Basics: ['amp', 'stereo_amp', 'sample_hold'],
  Filters: ['eq3', 'regalia'],
  Synths: ['saw', 'synth_simple', 'synth_mono'],
  'Brickworks effects': ['fx_phaser', 'fx_cab', 'fx_eq_3band', 'fx_comp', 'fx_noise_gate'],
  'Wave digital filters': Object.keys(examples).filter(id => examples[id].group === 'wdf')
}

export function fillExamples(select) {
  for (const [label, ids] of Object.entries(groups)) {
    const group = document.createElement('optgroup')
    group.label = label
    for (const id of ids) group.append(new Option(examples[id].title, id))
    select.append(group)
  }
}
