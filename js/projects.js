import { titles } from './plot.js'
import { firstBlock } from './syntax.js'

export function sourceProject(filename, code) {
  return { filename, code, entry: firstBlock(code) || 'main', values: {} }
}

export function validProject(project) {
  const { code, entry, filename, values, ranges = {}, plot = 'frequency', includePaths = [], optimizations = [] } = project || {}
  return typeof code === 'string' && typeof entry === 'string' &&
    (filename === undefined || typeof filename === 'string') &&
    values && typeof values === 'object' && Object.values(values).every(Number.isFinite) &&
    ranges && typeof ranges === 'object' && Object.values(ranges).every(Array.isArray) &&
    Array.isArray(includePaths) && Array.isArray(optimizations) &&
    Object.hasOwn(titles, plot)
}
