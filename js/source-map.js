// Pick the smallest enclosing expression at the caret. A selection also
// includes the expressions it covers, even when they share an operand.
function originsAt(map, file, start, end) {
  const ids = new Set()
  let enclosing, width = Infinity
  for (const [id, locations] of Object.entries(map.nodes)) {
    for (const loc of locations) {
      if (loc.file !== file) continue
      if (start <= loc.start && end >= loc.end) ids.add(+id)
      if (loc.start <= start && start < loc.end && end <= loc.end && loc.end - loc.start < width) {
        width = loc.end - loc.start
        enclosing = +id
      }
    }
  }
  if (!ids.size && enclosing != null) ids.add(enclosing)
  return ids
}

export function sourceIndex(model, stage, phase) {
  const { definitions, flat, sourceMap } = model
  const blocks = stage === 'blocks'
  const snapshot = stage === 'optimized' ? model.inspect() : null
  const merged = snapshot?.sourceMap[phase]
  const prepared = snapshot && new Map(snapshot.prepared[phase].nodes.map(n => [n.id, n]))

  function originals(item) {
    if (blocks) return [{ origin: item.traceId ?? item.id }]
    const ids = merged?.[item.id]
    if (ids) return ids.map(id => prepared.get(id))
    return item.raw ? [item.raw] : []
  }

  function locations(item) {
    const ids = new Set(originals(item).map(n => n.origin))
    return [...ids].flatMap(id => sourceMap.nodes[id] || [])
  }

  function match({ file, start, end }, open = []) {
    // The right half of the last letter puts the caret after the name.
    const text = sourceMap.files[file]
    if (start === end && /\w/.test(text.charAt(start - 1)) && /[\s,;()]/.test(text.charAt(start))) start--
    const ids = originsAt(sourceMap, file, start, end)
    const calls = new Set()
    const { instances } = flat
    for (const [id, loc] of Object.entries(sourceMap.definitions))
      if (loc.file === file && start < loc.end && (end > loc.start || start === loc.start))
        calls.add(+id)

    if (blocks) {
      // Project a hidden operation onto the nearest closed call.
      const containing = new Set()
      for (const def of definitions)
        if (def.nodes.some(n => ids.has(n.id))) containing.add(def.id)
      const hidden = new Set()
      for (let i = instances.length - 1; i > 1; i--) {
        const { definition, parent } = instances[i]
        if (calls.has(definition) || (!open.includes(i) && containing.has(definition))) {
          hidden.add(i)
          containing.add(instances[parent].definition)
        }
      }
      return item => ids.has(item.traceId ?? item.id) || item.related?.some(id => ids.has(id)) ||
        item.links.some(link => hidden.has(link.instance))
    }

    // Flat graphs have no call nodes. Follow the instance chain instead.
    const expanded = new Set()
    for (const [i, { definition, call, parent }] of instances.entries())
      if (calls.has(definition) || ids.has(call) || expanded.has(parent)) expanded.add(i)
    return item => originals(item).some(n => ids.has(n.origin) || expanded.has(n.instance))
  }
  return { locations, match }
}
