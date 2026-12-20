import { filterDemo } from './demo.js'
import { wavePath } from './wave.js'

const wave = document.querySelector('.wave')
const demo = document.querySelector('ciaramella-example')
const paths = Array.from({ length: 44 }, () => {
  const path = document.createElementNS(wave.namespaceURI, 'path')
  path.setAttribute('stroke', 'currentColor')
  path.setAttribute('stroke-width', '1.4')
  path.setAttribute('fill', 'none')
  wave.append(path)
  return path
})
function draw() {
  const a = demo.project.values.a
  for (const [i, path] of paths.entries())
    path.setAttribute('d', wavePath(a, i / (paths.length - 1)))
}
draw()
demo.addEventListener('projectchange', e => {
  if (e.detail !== 'code') draw()
})
filterDemo(document.querySelector('.demo'))
