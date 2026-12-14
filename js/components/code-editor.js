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
  result.append(text.slice(offset) + '\n')
  return result
}

// The textarea keeps native selection, undo, IME and keyboard navigation.
export function editor(root) {
  const field = root.querySelector('textarea')
  const pre = root.querySelector('pre')
  const lines = root.querySelector('.numbers')
  function scroll() {
    pre.style.transform = `translate(${-field.scrollLeft}px,${-field.scrollTop}px)`
    lines.style.transform = `translateY(${-field.scrollTop}px)`
  }
  function paint() {
    pre.replaceChildren(highlight(field.value))
    const count = field.value.split('\n').length
    lines.textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n')
    root.style.setProperty('--lines', count)
    scroll()
  }
  field.addEventListener('input', paint)
  field.addEventListener('scroll', scroll)
  field.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing) return
    const before = field.value.slice(0, field.selectionStart).split('\n').pop()
    const indent = before.match(/^\s*/)[0] + (/\{\s*$/.test(before) ? '    ' : '')
    if (!indent) return
    e.preventDefault()
    field.setRangeText('\n' + indent, field.selectionStart, field.selectionEnd, 'end')
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  return code => {
    field.value = code
    field.scrollTop = field.scrollLeft = 0
    paint()
  }
}
