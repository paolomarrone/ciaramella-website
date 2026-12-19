import test from 'node:test'
import assert from 'node:assert/strict'
import { graphs } from '../js/compiler.js'
import { decodeShare, encodeShare, snapshot, validProject, validSession } from '../js/projects.js'

test('a link reproduces the signal processor using only the files it reads', async () => {
  const project = {
    filename: 'src/main.crm', entry: 'mix', input: 'guitar-di', response: 'groupDelay',
    code: 'include <gain.crm>\ny = mix(x, a) { y = gain(x, a); }',
    values: { a: 0.3 }, defaults: { a: 0.5 }, initial: { x: 2 }, ranges: { a: [0, 1, 0.01] },
    includePaths: ['lib'], optimizations: [],
    files: {
      'lib/gain.crm': 'include "più #1.crm"\ny = gain(x, a) { y = twice(x)*a; }',
      'lib/più #1.crm': 'y = twice(x) { y = x+x; }',
      'other.crm': 'unrelated'
    }
  }
  const opts = { view: 'frequency', target: 'cpp', exports: { cpp: { headers: 'bw_math.h' } } }
  const original = graphs(project)
  const link = await encodeShare(snapshot(project, original.includes, opts))
  assert.match(link, /^[a-zA-Z0-9_-]+$/)
  const { files, active, target } = await decodeShare(link)
  const main = files[active]
  assert.deepEqual(files.map(f => f.project.entry), ['mix', 'gain', 'twice'])
  assert.ok(files.every(f => validProject(f.project)))
  assert.deepEqual({ target, view: main.view, exports: main.exports }, opts)
  const { files: all, ...settings } = project
  assert.deepEqual(main.project, settings)
  const sources = Object.fromEntries(files.map(({ project }) => [project.filename, project.code]))
  assert.deepEqual(graphs({ ...main.project, files: sources }).processor(), original.processor())
})

test('links omit local audio sources and built-in library files', async () => {
  for (const input of ['file', 'mic']) {
    const project = { code: 'include <filters.crm>\ny = main(x) { y = x; }', entry: 'main', values: {}, input }
    const session = snapshot(project, graphs(project).includes, { view: 'spectrum' })
    const { files } = await decodeShare(await encodeShare(session))
    assert.equal(files.length, 1)
    assert.equal(files[0].project.input, undefined)
  }
})

test('a truncated link fails to decode', async () => {
  const link = await encodeShare({ files: [] })
  await assert.rejects(decodeShare(link.slice(0, -4)))
})

test('validate the entire session before opening any tabs', () => {
  const project = { code: 'y = main(x) { y = x; }', entry: 'main', values: {} }
  const session = snapshot(project, [], { view: 'impulse' })
  assert.ok(validSession(session))
  assert.ok(!validSession({ ...session, active: 1 }))
  for (const bad of [null, { project, view: 'missing' }, { project: { ...project, values: { x: null } } }])
    assert.ok(!validSession({ ...session, files: [...session.files, bad] }))
})
