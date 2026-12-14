const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function text(x, y, label, cls = '', anchor = 'middle') {
  return `<text x="${x}" y="${y}" class="${cls}" text-anchor="${anchor}" dy=".35em">${escape(label)}</text>`
}

// Round the corners without crossing the midpoint of a short segment.
function path(points) {
  function towards([x, y], [a, b]) {
    const t = Math.min(0.5, 7 / (Math.abs(a - x) + Math.abs(b - y)))
    return [x + t * (a - x), y + t * (b - y)]
  }
  let d = 'M' + points[0]
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]
    d += 'L' + towards(p, points[i - 1]) + 'Q' + p + ' ' + towards(p, points[i + 1])
  }
  return d + 'L' + points.at(-1)
}

function bundles(edges) {
  const groups = new Map()
  for (const e of edges) {
    const key = e.output.signal
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(e)
  }
  return groups.values()
}

function wirePath(points, back) {
  const d = path(points)
  if (!back) return d
  const x = (points[2][0] + points[3][0]) / 2
  return d + `M${x + 3} ${points[2][1] - 4}l-6 4 6 4`
}

// Paint a narrow gap at each crossing, keeping branches of the same signal joined.
function wires(edges) {
  let svg = ''
  for (const group of bundles(edges)) {
    svg += `<path class="gap" d="${group.map(e => path(e.points)).join('')}"/>`
    for (const { from, to, input, output, points, back } of group) {
      const rate = back ? 'memory' : output.rate || ''
      svg += `<path class="wire ${rate} ${input.initial ? 'initial' : ''}" data-from="${from.id}" data-to="${to.id}"
        d="${wirePath(points, back)}"><title>${escape(output.name || output.label)} → ${escape(input.name || to.label)}</title></path>`
    }
  }
  return svg
}

// SVG can interpolate two paths with the same commands. A bend that
// appears or disappears starts or ends as a segment of zero length.
function pad(points, length) {
  const end = points.at(-1)
  while (points.length < length) points.push(end, end)
}

function animateWires(group, before, after, dx, dy, ratio, motion) {
  const old = [...bundles(before.edges)].flat()
  const edges = [...bundles(after.edges)].flat()
  const wires = group.querySelectorAll('.connections .wire')
  edges.forEach(({ from, to, output, input, points, back }, i) => {
    const p = old[i]
    if (p?.from.id !== from.id || p.to.id !== to.id || p.back !== back) return
    const a = p.points.map(([x, y]) => [dx + x * ratio, dy + y * ratio])
    const b = points.slice()
    // Pins move with the resized frame, even when their order changes.
    a[0][1] = dy + (p.from.y + output.dy * p.from.h / from.h) * ratio
    a.at(-1)[1] = dy + (p.to.y + input.dy * p.to.h / to.h) * ratio
    pad(a, b.length)
    pad(b, a.length)
    wires[i].animate({ d: [a, b].map(pts => `path("${wirePath(pts, back)}")`) }, motion)
  })
  for (const el of group.querySelectorAll('.gap')) el.animate([{ opacity: 0 }, { opacity: 1 }], motion)
}

// Start each surviving block at its previous screen position. The new
// contents grow with the frame, including when opening a nested call.
export function animateCalls(drawing, before, layers, camera, next) {
  const motion = { duration: 230, easing: 'cubic-bezier(.2,.7,.25,1)' }
  const ratio = before.scale / camera.scale
  const at = (x, y) => `translate(${x}px, ${y}px)`
  next.forEach(({ scene, x, y }, i) => {
    const was = layers.find(layer => layer.scene.instance === scene.instance)
    if (!was) return
    const old = new Map(was.scene.nodes.map(n => [n.id, n]))
    const group = drawing.children[i]
    const dx = (before.x - camera.x) / camera.scale + was.x * ratio - x
    const dy = (before.y - camera.y) / camera.scale + was.y * ratio - y
    animateWires(group, was.scene, scene, dx, dy, ratio, motion)
    for (const el of group.querySelectorAll('[data-node]')) {
      const n = scene.nodes[el.dataset.node]
      const p = old.get(n.id)
      if (!p) continue
      const left = dx + p.x * ratio
      const top = dy + p.y * ratio
      const sx = ratio * p.w / n.w, sy = ratio * p.h / n.h
      const scale = ` scale(${sx},${sy})`
      el.animate([{ transform: at(left, top) + scale }, { transform: at(n.x, n.y) }], motion)
      if (n.inside && p.inside?.instance !== n.inside.instance) {
        const content = drawing.children[i + 1]
        content.animate([
          { transform: at(x + left + n.innerX * sx, y + top + n.innerY * sy) + scale, opacity: 0 },
          { transform: at(x + n.x + n.innerX, y + n.y + n.innerY), opacity: 1 }
        ], motion)
      }
    }
  })
}

function header(n) {
  const { w } = n
  const cap = `<path class="cap" d="M0 31V9Q0 0 9 0H${w - 9}Q${w} 0 ${w} 9V31Z"/>`
  return cap + text(12, 15, n.label, 'title', 'start')
}

function frame(n) {
  const { w, h, inside } = n
  let svg = `<rect class="body" width="${w}" height="${h}" rx="9"/>` + header(n)
  for (const [i, arm] of n.kind === 'branch' ? n.links.entries() : []) {
    const x = w - 136 + 52 * i
    svg += `<g data-arm="${i}" tabindex="0" role="button" aria-pressed="${arm.instance === inside.instance}">
      <rect x="${x}" y="4" width="48" height="23" rx="5"/>${text(x + 24, 15, arm.title, 'pin')}</g>`
  }
  svg += `<path class="fold" d="M${w - 23} 16h12"/>`
  function terminal(p, side) {
    if (p.end != null)
      return `<path class="wire ${p.rate || ''}" d="M${side} ${p.dy}H${p.end}"/>`
    if (p.dy < 31) return ''
    return text(side ? w - 12 : 12, p.dy, p.name, 'literal', side ? 'end' : 'start')
  }
  for (const p of n.rows) svg += terminal(p, 0)
  for (const p of n.outputs) if (p.connected) svg += terminal(p, w)
  return svg
}

function body(n) {
  if (n.inside) return frame(n)
  const { w, h, kind, label, rows, outputs } = n
  const x = w / 2, y = h / 2
  const box = r => `<rect class="body" width="${w}" height="${h}" rx="${r}"/>`
  if (kind === 'block' || kind === 'branch') {
    let svg = box(9) + header(n)
    for (const p of rows) {
      svg += text(11, p.dy, p.name, 'pin', 'start')
      if (p.literal) svg += text(18 + 7 * p.name.length, p.dy, p.literal, 'literal', 'start')
    }
    for (const p of outputs) svg += text(w - 11, p.dy, p.name, 'pin', 'end')
    if (n.hidden) svg += `<g data-fixed tabindex="0" role="button"><rect x="4" y="${h - 26}" width="${w - 8}" height="22" rx="4"/>
      ${text(11, h - 15, '+' + n.hidden + ' fixed', 'literal', 'start')}</g>`
    if (kind === 'branch') n.links.forEach(({ title }, i) => {
      const left = 5 + i * (x - 3)
      svg += `<g data-arm="${i}" tabindex="0" role="button"><rect x="${left}" y="${h - 30}" width="${x - 7}" height="24" rx="5"/>
        ${text(left + (x - 7) / 2, h - 18, title, 'pin')}</g>`
    })
    return svg
  }
  if (n.prefix) return box(8) + text(13, y, '‹', 'sign') + text(x + 7, y, label)
  if (n.control) return box(y) + text(14, y, label, '', 'start') + text(w - 13, y, '', 'reading', 'end')
  if (n.initial) return box(y) + text(13, y, label, '', 'start') + text(w - 12, y, '@' + n.initial, 'seed', 'end')
  if (kind === 'op' || kind === 'delay') return box(11) + text(x, y, label, label.length < 2 ? 'sign' : 'func')
  return box(y) + text(x, y, label)
}

function node(n, i) {
  const { x, y, w, kind, label, rate } = n
  let title = n.raw ? label + '  #' + n.id : label
  if (kind === 'block') title = 'Open ' + n.links[0].title
  if (n.prefix) title = 'Trace ' + title
  if (n.inside) title = 'Collapse ' + label
  let pins = ''
  for (const p of n.rows) {
    if (!p.literal) pins += `<circle class="inlet" cx="0" cy="${p.dy}" r="3.3"><title>${escape(p.label)}</title></circle>`
  }
  for (const p of n.outputs) {
    if (p.connected) pins += `<circle class="outlet ${p.rate || 'unknown'}" cx="${w}" cy="${p.dy}" r="3.3"><title>${escape(p.name || p.label)}</title></circle>`
  }
  return `<g transform="translate(${x},${y})" class="node ${kind} ${rate || ''} ${n.inside ? 'opened' : ''}" data-node="${i}" tabindex="0" role="button">
    <title>${escape(title)}</title>${body(n)}${pins}</g>`
}

export function svg({ nodes, edges }) {
  return '<g class="connections">' + wires(edges) + '</g>' + nodes.map(node).join('')
}
