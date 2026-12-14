import { insertKey } from './components/code-editor.js'

export function mobileLayout(demo, field) {
  const compact = matchMedia('(max-width:760px), (pointer:coarse) and (max-width:1024px) and (max-height:540px)')
  const utilities = document.querySelector('#utilities')
  const panes = document.querySelectorAll('#panes [value]')
  const controls = document.querySelector('#controls')
  const keys = document.querySelector('#keys')
  const viewport = window.visualViewport

  // Some mobile keyboards shrink only the visual viewport.
  function resize() {
    if (!viewport) return
    const height = compact.matches && viewport.scale === 1 && viewport.height < innerHeight
      ? viewport.height + 'px' : ''
    document.body.style.setProperty('--visible-height', height)
  }
  function layout() {
    document.body.classList.toggle('mobile', compact.matches)
    demo.toggleAttribute('mobile', compact.matches)
    utilities.popover = compact.matches ? 'auto' : null
    resize()
  }
  viewport?.addEventListener('resize', resize)
  layout()
  compact.onchange = layout
  utilities.onclick = () => {
    if (utilities.popover) utilities.hidePopover()
  }

  function showPane(name) {
    demo.dataset.pane = name
    for (const button of panes) button.setAttribute('aria-pressed', button.value === name)
  }
  for (const button of panes) button.onclick = () => showPane(button.value)
  function showControls(open) {
    demo.toggleAttribute('controls-open', open)
    controls.setAttribute('aria-expanded', open)
  }
  controls.onclick = () => showControls(!demo.hasAttribute('controls-open'))

  field.addEventListener('focus', () => demo.setAttribute('editing', ''))
  field.addEventListener('blur', () => demo.removeAttribute('editing'))
  // Keep the keyboard and selection when tapping a shortcut.
  keys.onmousedown = e => e.preventDefault()
  keys.onclick = e => {
    const key = e.target.closest('button')
    if (!key) return
    if (key.value === 'done') return field.blur()
    if (key.value === 'undo') return field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'historyUndo' }))
    insertKey(field, key.value || key.textContent)
  }

  return function showCode(project) {
    showPane('code')
    if (project) showControls(innerHeight >= 700 && Object.keys(project.values).length <= 2)
  }
}
