import { examples, groups, fillExamples } from './catalog.js'
import { revision } from './vendor/examples.js'
import { icon } from './icons.js'

const notes = {
  amp: 'Level 0.5 gives unity gain. The maximum setting doubles the amplitude.',
  stereo_amp: 'Pan the stereo image left or right. Gain and balance use 10 ms smoothing.',
  sample_hold: 'Hold every second sample. Bypass freezes the sampling phase and the held value.',
  eq3: 'A 120 Hz low shelf, a bell at 1 kHz and an 8 kHz high shelf with output trim.',
  regalia: 'Three allpass sections shape the spectrum. Each control covers −20 to +20 dB with unity at 0.5.',
  saw: 'Raise the frequency and switch antialiasing on and off to hear the PolyBLEP correction.',
  synth_simple: 'A pulse oscillator through a resonant lowpass. Change key with the gate open for legato.',
  synth_mono: 'Detuned saw and pulse oscillators with noise. Turn up the wheel to add vibrato.',
  fx_phaser: 'Four allpass stages sweep two notches. Set rate to zero to freeze the sweep.',
  fx_cab: 'Four state variable filters model the low and high resonances of a speaker cabinet.',
  fx_eq_3band: 'Two shelves and a bell. Adjust peak bandwidth in octaves and gains in dB.',
  fx_comp: 'Lower the threshold to compress the drum peaks. Use gain to match the original level.',
  fx_noise_gate: 'Attenuate quiet sounds. The release time controls how much of the drum tail remains.',
  rc_lowpass: 'Read the voltage across the capacitor, with inverted polarity. The analog cutoff ranges from 0.1 to 0.4 times the sample rate.',
  rc_lowpass3: 'Three independent RC stages share a cutoff. Compare the optimized graph with CSE on and off.',
  rc_highpass: 'Read the resistor voltage in a series RC circuit. Cutoff ranges from 0.001 to 0.25 times the sample rate before discretization.',
  rl_split: 'The voltages across a resistor and an inductor give complementary lowpass and highpass outputs.',
  allpass: 'The magnitude stays flat. Watch the impulse change as the filter shifts phase.',
  series_rlc: 'A single loop produces lowpass, bandpass and highpass outputs, in that order. Control q spans 0.5 to 10.',
  parallel_rlc: 'The parallel load gives a bandpass. The source resistor gives the complementary notch.',
  lc_ladder: 'A ladder of inductors and capacitors creates a steeper lowpass response.',
  guitar_pickup: 'The coil, cable capacitance and tone control form a resonant network. Turn up tone to reveal the peak.',
  mass_spring_damper: 'A force drives a 10 g mass. The plot shows displacement in metres. Playback scales it by the spring stiffness.'
}
const nav = document.querySelector('.chooser')
const select = document.querySelector('.selection select')
const demo = document.querySelector('ciaramella-example')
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
  const hash = location.hash.slice(1)
  const id = Object.hasOwn(examples, hash) ? hash : 'saw'
  const example = examples[id]
  const ids = Object.values(groups).flat()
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
