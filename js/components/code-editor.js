function highlight(text) {
  const tokens = /(#.*|\.\.\..*)|("[^"]*"|<[^<>\n]*\.crm>)|\b(if|else|include|fs|delay1)\b|\b(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([a-zA-Z_]\w*)(?=\s*\()|(@\w+)|([+*/=<>!-])/g
  const types = ['comment', 'path', 'keyword', 'number', 'call', 'init', 'op']
  const result = document.createDocumentFragment()
  let offset = 0
  for (const match of text.matchAll(tokens)) {
    const span = document.createElement('span')
    span.className = types[match.slice(1).findIndex(Boolean)]
    span.textContent = match[0]
    result.append(text.slice(offset, match.index), span)
    offset = match.index + match[0].length
  }
  result.append(text.slice(offset))
  return result
}

const spaces = '    '

// Replace the selected line prefixes in one edit so Undo restores them together.
function editLines(code, from, start, end, key, unit) {
  // A selection ending in column one leaves that line alone.
  const last = end > start && code[end - 1] === '\n' ? end - 1 : end
  const newline = code.indexOf('\n', last)
  const lines = code.slice(from, newline < 0 ? code.length : newline).split('\n')
  const uncomment = key === 'Comment' && lines.some(s => s.trim()) &&
    lines.every(s => !s.trim() || /^\s*#/.test(s))
  const change = { from, to: from, text: '', start, end }

  function replace(at, remove, insert) {
    change.text += code.slice(change.to, at) + insert
    change.to = at + remove
    const delta = i => i < at ? 0 : insert.length - Math.min(remove, i - at)
    if (start !== from || start === end) change.start += delta(start)
    change.end += delta(end)
  }

  let pos = from
  for (const line of lines) {
    const at = pos
    pos += line.length + 1
    if (!line.trim() && lines.length > 1) continue
    if (key === 'Outdent') {
      const count = line.match(/^(\t| {0,4})/)[0].length
      if (count) replace(at, count, '')
    } else if (key === 'Tab') {
      replace(at, 0, unit)
    } else if (key === 'Comment') {
      const marker = at + line.match(/^\s*/)[0].length
      if (uncomment) replace(marker, code[marker + 1] === ' ' ? 2 : 1, '')
      else replace(marker, 0, '# ')
    }
  }
  return change
}

export function edit(code, start, end, key) {
  if (key === '()' || key === '{}') {
    const text = key[0] + code.slice(start, end) + key[1]
    return { from: start, to: end, text, start: start + 1, end: end + 1 }
  }
  if (key === '@' || key === '=' || key === '#') return { from: start, to: end, text: key }

  const from = start && code.lastIndexOf('\n', start - 1) + 1
  const before = code.slice(from, start)
  const indent = before.match(/^[ \t]*/)[0]
  const column = before.length - before.lastIndexOf('\t') - 1
  if (key === 'Backspace' || key === '}') {
    if (start !== end || !indent || before !== indent) return
    const count = indent.endsWith('\t') ? 1 : column % spaces.length || spaces.length
    if (key === 'Backspace' && count === 1) return
    return { from: start - count, to: start, text: key === '}' ? '}' : '' }
  }

  // The examples use tabs, while the Playground starts with four spaces.
  const unit = code.match(/^[ \t]+(?=\S)/m)?.[0].startsWith('\t') ? '\t' : spaces
  if (key === 'Tab' && start === end) {
    const text = unit === '\t' ? unit : spaces.slice(column % spaces.length)
    return { from: start, to: end, text }
  }
  if (key === 'Enter') {
    const open = /\{\s*$/.test(before.split('#', 1)[0])
    const text = '\n' + indent + (open ? unit : '')
    if (open && code[end] === '}') {
      const caret = start + text.length
      return { from: start, to: end, text: text + '\n' + indent, start: caret, end: caret }
    }
    if (text !== '\n') return { from: start, to: end, text }
    return
  }
  return editLines(code, from, start, end, key, unit)
}

function apply(field, change) {
  const { from, to, text, start, end } = change
  if (field.value.slice(from, to) === text) return
  const direction = field.selectionDirection
  field.setSelectionRange(from, to)
  // insertText participates in the browser's undo history and fires input.
  if (!document.execCommand?.(text ? 'insertText' : 'delete', false, text)) {
    field.setRangeText(text, from, to, 'end')
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  if (start != null) field.setSelectionRange(start, end, direction)
}

export function insertKey(field, key) {
  const change = edit(field.value, field.selectionStart, field.selectionEnd, key)
  field.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertText', data: change.text }))
  apply(field, change)
}

export function editor(root) {
  const field = root.querySelector('textarea')
  const pre = root.querySelector('pre')
  function scroll() {
    pre.style.transform = `translate(${-field.scrollLeft}px,${-field.scrollTop}px)`
    pre.style.setProperty('--scroll-x', field.scrollLeft + 'px')
  }
  function paint() {
    const lines = field.value.split('\n').map((text, i) => {
      const line = document.createElement('span')
      line.dataset.line = i + 1
      line.append(highlight(text))
      return line
    })
    pre.replaceChildren(...lines)
    root.style.setProperty('--lines', lines.length)
    scroll()
  }
  field.addEventListener('input', paint)
  field.addEventListener('scroll', scroll)
  let escape = false
  field.setAttribute('aria-description', 'Tab indents. Shift+Tab outdents. Press Escape then Tab to leave the editor.')
  field.addEventListener('blur', () => { escape = false })
  field.addEventListener('keydown', e => {
    if (e.isComposing || e.defaultPrevented || e.key === 'Shift') return
    const leave = escape && e.key === 'Tab'
    escape = e.key === 'Escape'
    if (leave || e.altKey) return
    let key = e.key
    if (e.ctrlKey || e.metaKey) {
      if (key !== '/') return
      key = 'Comment'
    } else if (key === 'Tab' && e.shiftKey) key = 'Outdent'
    else if (!['Tab', 'Enter', 'Backspace', '}'].includes(key)) return
    const change = edit(field.value, field.selectionStart, field.selectionEnd, key)
    if (!change) return
    e.preventDefault()
    apply(field, change)
  })
  return code => {
    field.value = code
    field.scrollTop = field.scrollLeft = 0
    paint()
  }
}
