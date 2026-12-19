// A declaration can span lines with "...". Comments and include paths are single tokens.
const signature = /^[ \t]*\((?:[\w, \t]|\.\.\..*\r?\n)*\)(?:[ \t]|\.\.\..*\r?\n)*\{/
const pattern = /(#.*|\.\.\..*)|("[^"\n]*"|<[^<>\n]*\.crm>)|\b(if|else|include|fs|delay1)\b|\b(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([a-zA-Z_]\w*)(?=[ \t]*\()|(@\w+)|([+*/=<>!-])|([a-zA-Z_]\w*)|([{}])|(\n)/g
const types = ['comment', 'path', 'keyword', 'number', 'call', 'init', 'op', 'id', 'brace', 'newline']

export function* tokens(code, { entry, values = {} } = {}) {
  let depth = 0, inEntry = false
  for (const match of code.matchAll(pattern)) {
    const text = match[0]
    let type = types[match.slice(1).findIndex(Boolean)]
    if (type === 'brace') {
      depth = text === '{' ? depth + 1 : Math.max(0, depth - 1)
      inEntry = false
      continue
    }
    if (type === 'call' && !depth && signature.test(code.slice(match.index + text.length))) {
      inEntry = text === entry
      type = inEntry ? 'entry' : 'block'
    }
    if (type === 'id') {
      // Helpers can be called at different rates.
      if (!inEntry) continue
      type = Object.hasOwn(values, text) ? 'control-input' : 'audio-input'
    }
    yield { index: match.index, type, text }
  }
}

export function firstBlock(code) {
  for (const token of tokens(code))
    if (token.type === 'block') return token.text
}
