import { examples, groups, fillExamples } from './catalog.js'
import { revision } from './vendor/examples.js'
import { icon } from './icons.js'

const notes = {
  amp: 'Level 0.5 gives unity gain. The maximum setting doubles the amplitude.',
  stereo_amp: 'Pan the stereo image left or right. Gain and balance use 10 ms smoothing.',
  sample_hold: 'At 48 kHz, keeping one sample in 16 gives an effective rate of 3 kHz. Raise period for more aliasing. The plot shows a ramp through the effect.',
  eq3: 'A 120 Hz low shelf, a bell at 1 kHz and an 8 kHz high shelf with output trim.',
  regalia: 'Three allpass sections shape the spectrum. Each control covers −20 to +20 dB with unity at 0.5.',
  saw: 'In Spectrum, set frequency to 0.8 and toggle antialiasing. Watch the peak near 1.74 kHz, below the 5.14 kHz fundamental.',
  synth_simple: 'A pulse oscillator through a resonant lowpass. Change key with the gate open for legato.',
  synth_mono: 'Detuned saw and pulse oscillators with noise. Turn up the wheel to add vibrato.',
  fx_phaser: 'Four allpass stages sweep two notches. Watch the output level dip as a notch crosses the 300 Hz test tone.',
  fx_cab: 'Four state variable filters model the low and high resonances of a speaker cabinet.',
  fx_eq_3band: 'Two shelves and a bell. Adjust peak bandwidth in octaves and gains in dB.',
  fx_comp: 'Lower the threshold to compress the drum peaks. The plot shows the output level for a 300 Hz tone that gets louder from 200 to 600 ms.',
  fx_noise_gate: 'Adjust release to hear how much of the drum tail remains. The 300 Hz test tone drops back below the initial threshold at 600 ms.',
  rc_lowpass3: 'Three lowpass stages in series roll off at 18 dB per octave. Each stage sweeps from 80 Hz to 8 kHz, with 800 Hz at the midpoint.',
  rc_highpass: 'Read the resistor voltage in a series RC circuit. The analog cutoff sweeps from 80 Hz to 8 kHz, with 800 Hz at the midpoint.',
  rl_split: 'Try headphones. Turn cutoff up to move the guitar from the highpass on the right to the lowpass on the left. The midpoint is 800 Hz.',
  allpass: 'Sweep cutoff to move the −90° crossing. Switch to Magnitude to see the flat 0 dB response.',
  series_rlc: 'A single loop produces lowpass, bandpass and highpass outputs, in that order. Control q spans 0.5 to 10.',
  parallel_rlc: 'The parallel load gives a bandpass. The source resistor gives the complementary notch.',
  lc_ladder: 'A ladder of inductors and capacitors creates a steeper lowpass response.',
  guitar_pickup: 'The coil, cable capacitance and tone control form a resonant network. Turn up tone to reveal the peak.',
  mass_spring_damper: 'A force drives a 10 g mass. The plot shows displacement in metres. Playback scales it by the spring stiffness.'
}
const nav = document.querySelector('.chooser')
const select = document.querySelector('.selection select')
const demo = document.querySelector('ciaramella-example')
const ids = Object.values(groups).flat()
fillExamples(select)
select.onchange = () => { location.hash = select.value }
for (const [title, ids] of Object.entries(groups)) {
  const section = document.createElement('h3')
  section.textContent = title
  nav.append(section)
  for (const id of ids) {
    const link = document.createElement('a')
    link.href = '#' + id
    link.textContent = examples[id].title
    nav.append(link)
  }
}

function show() {
  const hash = location.hash === '#rc_lowpass' ? 'rc_lowpass3' : location.hash.slice(1)
  const id = ids.includes(hash) ? hash : 'saw'
  const example = examples[id]
  const next = ids[(ids.indexOf(id) + 1) % ids.length]
  for (const link of nav.querySelectorAll('a'))
    link.setAttribute('aria-current', link.hash === '#' + id ? 'location' : 'false')
  select.value = id
  document.querySelector('.selection h2').textContent = example.title
  document.querySelector('.description').textContent = notes[id]
  document.querySelector('.source').href = `https://github.com/paolomarrone/Zampogna/blob/${revision}/examples/${example.filename}`
  document.querySelector('.credit').hidden = example.group !== 'brickworks'
  const link = document.querySelector('.next')
  link.href = '#' + next
  link.innerHTML = examples[next].title + icon('arrow')
  demo.load(example)
}
window.addEventListener('hashchange', show)
show()
