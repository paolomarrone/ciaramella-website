// Track the midpoint and distance of two fingers. A single pointer just pans.
export function gestures(surface, { tap, move, hover }) {
  const pointers = new Map()
  let start

  surface.onpointerdown = e => {
    if (e.button !== 0 || pointers.size === 2) return
    start = pointers.size ? null : e.target
    pointers.set(e.pointerId, e)
    surface.setPointerCapture(e.pointerId)
  }
  surface.onpointermove = e => {
    const last = pointers.get(e.pointerId)
    if (!last) return hover?.(e)
    const dx = e.clientX - last.clientX, dy = e.clientY - last.clientY
    if (start && Math.abs(dx) + Math.abs(dy) < 4) return
    start = null
    pointers.set(e.pointerId, e)
    if (pointers.size === 1) return move(e, dx, dy)

    const [a, b] = pointers.values()
    const other = a === e ? b : a
    const distance = p => Math.max(1, Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY))
    const center = { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }
    move(center, dx / 2, dy / 2, distance(e) / distance(last))
  }
  surface.onpointerup = surface.onpointercancel = surface.onlostpointercapture = e => {
    if (!pointers.delete(e.pointerId)) return
    if (start && e.type === 'pointerup') tap(e, start)
    start = null
  }
}
