import { measure } from './analysis.js'

self.onmessage = ({ data: { id, program, view, values } }) => {
  try {
    postMessage({ id, series: measure(program, view, values) })
  } catch (error) {
    postMessage({ id, error: error.message })
  }
}
