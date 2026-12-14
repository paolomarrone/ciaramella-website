export function position(field) {
  return {
    start: field.selectionStart, end: field.selectionEnd, direction: field.selectionDirection,
    top: field.scrollTop, left: field.scrollLeft
  }
}

export function move(field, pos) {
  if (!pos) return
  field.setSelectionRange(pos.start, pos.end, pos.direction)
  // Wait for the stylesheet on reload and for the browser to reveal the caret.
  function scroll() {
    if (field.selectionStart !== pos.start || field.selectionEnd !== pos.end) return
    field.scrollTop = pos.top
    field.scrollLeft = pos.left
  }
  if (document.readyState === 'complete') requestAnimationFrame(scroll)
  else window.addEventListener('load', scroll, { once: true })
}

export function checkpoint(tab, pos) {
  tab.undo.push({ code: tab.project.code, pos })
  if (tab.undo.length > 100) tab.undo.shift()
  tab.redo.length = 0
}

// The Playground shares one textarea. Keep Undo scoped to the current file.
export function trackEdits(field, active) {
  let before, last

  function undo(redo) {
    const tab = active()
    const source = redo ? tab.redo : tab.undo
    const target = redo ? tab.undo : tab.redo
    if (!source.length) return
    target.push({ code: field.value, pos: position(field) })
    const { code, pos } = source.pop()
    field.value = code
    last = before = null
    field.dispatchEvent(new Event('input', { bubbles: true }))
    move(field, pos)
  }

  field.addEventListener('keydown', e => {
    if (e.isComposing) return
    const key = e.key.toLowerCase()
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
      e.preventDefault()
      undo(e.shiftKey || key === 'y')
      return
    }
    // Commands like indent can fire input without beforeinput.
    before = position(field)
  }, true)
  field.addEventListener('beforeinput', e => {
    if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
      e.preventDefault()
      undo(e.inputType === 'historyRedo')
    } else before = position(field)
  })

  field.addEventListener('input', e => {
    if (!before) return
    const tab = active()
    const type = e.inputType
    const typing = (type === 'insertText' && e.data?.length === 1) ||
      type === 'deleteContentBackward' || type === 'deleteContentForward'
    if (!typing || last?.tab !== tab || last.type !== type || e.timeStamp - last.time > 600 ||
        before.start !== before.end || before.start !== last.caret) {
      checkpoint(tab, before)
    }
    last = typing ? { tab, type, time: e.timeStamp, caret: field.selectionStart } : null
    before = null
  }, true)
  field.addEventListener('blur', () => { last = before = null })
}
