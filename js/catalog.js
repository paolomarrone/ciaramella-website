import { presets, sources } from './vendor/examples.js'

// Ranges are local to the demo. Ciaramella controls have no implied units.
const db = [-18, 18, 0.1, 'dB']
const hz = [30, 12000, 1, 'Hz', 'log']
const q = [0.5, 8, 0.01]
const toggle = [0, 1, 1]
const percent = [0, 100, 1, '%']
const gate = { gate: toggle }
const times = {
  threshold: [-60, 0, 1, 'dB'], ratio: [1, 20, 0.1],
  attack: [1, 100, 1, 'ms', 'log'], release: [1, 500, 1, 'ms', 'log']
}

export const examples = {}
function add(id, title, input, plot = 'frequency', ranges = {}, entry = id) {
  const { filename, values } = presets[entry]
  examples[id] = { filename, title, entry, values, plot, ranges, input, code: sources[filename] }
}

add('amp', 'Amplifier', 'preachin-dem-blues', 'transfer')
add('stereo_amp', 'Stereo balance', 'the-fourth-colour', 'tone')
add('tremolo', 'Tremolo', 'the-boss', 'envelope',
  { enabled: toggle, rate: [0.5, 12, 0.1, 'Hz', 'log'] })
add('sample_hold', 'Sample rate reducer', 'drums-128', 'samples',
  { period: [1, 64, 1, 'samples'], bypass: toggle })

add('eq3', 'Three-band EQ', 'no-02', 'frequency',
  { bass: db, mid: db, treble: db, trim: db })
add('regalia', 'Regalia EQ', 'virrey-trefusis')
add('fx_eq_3band', 'Parametric EQ', 'walk-in-forest', 'frequency',
  { ls_cutoff: hz, ls_gain: db, ls_q: q, peak_cutoff: hz, peak_gain: db, peak_bw: [0.1, 4, 0.1, 'oct'],
    hs_cutoff: hz, hs_gain: db, hs_q: q })

add('saw', 'Sawtooth', '', 'waveform',
  { enable: toggle, antialias: toggle })
add('synth_simple', 'Simple lead', '', 'waveform', gate, 'simple_lead')
add('synth_mono', 'Mono bass', '', 'waveform', gate, 'mono_bass')

add('fx_phaser', 'Phaser', 'blazing-day', 'level',
  { rate: [0, 8, 0.01, 'Hz'], amount: [0, 4, 0.01, 'oct'], center: hz })
add('fx_comp', 'Compressor', 'drums-128',
  'burst', { ...times, gain: db })
add('fx_noise_gate', 'Noise gate', 'drums', 'burst', times)

add('fx_cab', 'Cabinet', 'guitar-di', 'frequency',
  { cutoff_low: percent, cutoff_high: percent, tone: percent })
add('fx_drive', 'Overdrive', 'guitar-di', 'graph',
  { drive: percent, tone: percent, volume: percent })
add('fx_dist', 'Distortion', 'guitar-di', 'tone',
  { distortion: percent, tone: percent, volume: percent })
add('fx_fuzz', 'Fuzz', 'guitar-di', 'tone',
  { fuzz: percent, volume: percent })
add('fx_wah', 'Wah', 'guitar-di', 'frequency', { wah: percent })

add('rc_lowpass', 'RC lowpass', 'julia-delaney')
add('rc_lowpass3', 'Three RC stages', 'julia-delaney')
add('rc_highpass', 'RC highpass', 'drums-128')
add('rl_split', 'RL split', 'guitar-di')
add('allpass', 'First-order allpass', 'drums')
examples.allpass.response = 'phase'
add('series_rlc', 'Series RLC', 'sky-guide')
add('parallel_rlc', 'Parallel RLC', 'just-a-blip')
add('lc_ladder', 'LC ladder', 'julia-delaney')
add('guitar_pickup', 'Guitar pickup', 'guitar-di')
add('mass_spring_damper', 'Mass–spring–damper', 'beatbox', 'impulse')

add('buchla', 'Buchla lowpass-gate', '', 'graph', { dry: toggle })

add('guitar_rig', 'Guitar rig', 'guitar-di', 'graph',
  { pedal: [1, 3, 1], amount: percent, cabinet: toggle })
add('auto_wah', 'Auto-wah', 'guitar-di', 'graph',
  { sensitivity: [0, 6, 0.01] })
add('clipper', 'Diode clipper', 'guitar-di', 'tone',
  { drive: [1, 14, 0.1], diodes: toggle })
add('sidechain', 'Sidechain', 'bass', 'envelope',
  { bpm: [60, 180, 1], release: times.release })
add('spring', 'Spring percussion', '', 'graph',
  { rate: [1, 6, 0.1, 'Hz'], pitch: [100, 800, 1, 'Hz', 'log'], damping: [0.005, 0.1, 0.001, '', 'log'] })

export const groups = {
  'Start here': ['tremolo', 'sample_hold', 'eq3'],
  Synths: ['saw', 'buchla', 'synth_mono'],
  Guitar: ['guitar_rig', 'auto_wah', 'clipper'],
  Effects: ['fx_phaser', 'fx_comp', 'sidechain', 'fx_eq_3band'],
  'Physical models': ['guitar_pickup', 'spring']
}

export const playground = {
  ...groups,
  'Learn & library': ['amp', 'stereo_amp', 'synth_simple', 'fx_noise_gate', 'regalia'],
  Pedals: ['fx_drive', 'fx_dist', 'fx_fuzz', 'fx_wah', 'fx_cab'],
  'Wave digital filters': ['rc_lowpass3', 'rc_highpass', 'rl_split', 'allpass', 'series_rlc',
    'parallel_rlc', 'lc_ladder', 'mass_spring_damper']
}

export function exampleId(id) {
  return id === 'pluck' ? 'buchla' : id
}

export function fillExamples(select, menu = groups) {
  for (const [label, ids] of Object.entries(menu)) {
    const group = document.createElement('optgroup')
    group.label = label
    for (const id of ids) group.append(new Option(examples[id].title, id))
    select.append(group)
  }
}
