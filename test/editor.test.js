import test from 'node:test'
import assert from 'node:assert/strict'
import { edit } from '../js/components/code-editor.js'
import { firstBlock, tokens } from '../js/syntax.js'

// Brackets mark the selection. [] is the caret.
function press(key, source) {
  const start = source.indexOf('['), end = source.indexOf(']') - 1
  const code = source.replace('[', '').replace(']', '')
  const change = edit(code, start, end, key)
  const { from, to, text } = change
  const result = code.slice(0, from) + text + code.slice(to)
  const a = change.start ?? from + text.length
  const b = change.end ?? a
  return result.slice(0, a) + '[' + result.slice(a, b) + ']' + result.slice(b)
}

test('touch shortcuts enclose the selection or place the caret inside a pair', () => {
  assert.equal(press('()', 'f[]'), 'f([])')
  assert.equal(press('{}', 'f(x) [y = x]'), 'f(x) {[y = x]}')
  assert.equal(press('@', '[]y = 0'), '@[]y = 0')
})

test('Tab follows the file indentation and advances to the next stop', () => {
  assert.equal(press('Tab', '[]x'), '    []x')
  assert.equal(press('Tab', '  []x'), '    []x')
  assert.equal(press('Tab', '\tx\n[]y'), '\tx\n\t[]y')
  assert.equal(press('Outdent', '\t[]x'), '[]x')
  assert.equal(press('Outdent', '  []x'), '[]x')
  assert.equal(press('Outdent', 'x[]'), 'x[]')
})

test('indenting a selection leaves the following line and empty lines alone', () => {
  const whole = '[a\n\nb\n]c'
  assert.equal(press('Tab', whole), '[    a\n\n    b\n]c')
  const blank = '[a\n  \nb]'
  assert.equal(press('Outdent', press('Tab', blank)), blank)
  const partial = 'a[bc\nd]ef'
  const indented = press('Tab', partial)
  assert.equal(indented, '    a[bc\n    d]ef')
  assert.equal(press('Outdent', indented), partial)
})

test('Enter and closing braces follow the surrounding block', () => {
  assert.equal(press('Enter', '{[]}'), '{\n    []\n}')
  assert.equal(press('Enter', '\tx {[]'), '\tx {\n\t\t[]')
  assert.equal(press('Enter', '    # {[]'), '    # {\n    []')
  assert.equal(press('}', '        []'), '    }[]')
  assert.equal(press('Backspace', '      []'), '    []')
  assert.equal(edit('    x', 5, 5, 'Backspace'), undefined)
})

test('line comments preserve indentation and existing comments', () => {
  const source = '[    a\n\n    # b]'
  const commented = press('Comment', source)
  assert.equal(commented, '[    # a\n\n    # # b]')
  assert.equal(press('Comment', commented), source)
})

test('only the entry declaration gets input colors, even with repeated names', () => {
  const code = [
    '# y = main(fake) {',
    'y = helper(x, a) {',
    '    z = main(x, a) { z = x + a; }',
    '    y = main(x, a)',
    '}',
    'l, r = main(x, ... comment with {',
    '    a, b) {',
    '    l = x*a',
    '    r = x*b',
    '}'
  ].join('\n')
  function signature(entry, values) {
    return [...tokens(code, { entry, values })]
      .filter(t => t.type === 'entry' || t.type.endsWith('-input'))
      .map(t => [t.text, t.type])
  }
  assert.deepEqual(signature('main', { a: 0, b: 1 }), [
    ['main', 'entry'], ['x', 'audio-input'], ['a', 'control-input'], ['b', 'control-input']
  ])
  assert.deepEqual(signature('helper', {}), [
    ['helper', 'entry'], ['x', 'audio-input'], ['a', 'audio-input']
  ])
  assert.deepEqual(signature('other', {}), [])
})

test('file imports skip comments, paths and calls when choosing an entry', () => {
  const code = [
    '# y = commented(x) {',
    'include "name = fake(arg) {.crm"',
    'a = abs(1)',
    'y = filter(x, ...',
    '    gain) ...',
    '{ y = gain * x; }'
  ].join('\n')
  assert.equal(firstBlock(code), 'filter')
  assert.equal(firstBlock('a = abs(1)'), undefined)
})
