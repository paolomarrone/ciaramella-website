import test from 'node:test'
import assert from 'node:assert/strict'
import { zip } from '../js/zip.js'

test('ZIP directory points to each uncompressed file by byte offset', async () => {
  const files = [
    { name: 'lib/più.crm', str: '# π\n', crc: 0xa1d4addf },
    { name: 'build/C/test.c', str: '123456789', crc: 0xcbf43926 }
  ]
  const bytes = Buffer.from(await zip(files).arrayBuffer())
  const end = bytes.length - 22
  assert.equal(bytes.readUInt32LE(end), 0x06054b50)
  assert.equal(bytes.readUInt16LE(end + 10), files.length)
  let record = bytes.readUInt32LE(end + 16)
  for (const { name, str, crc } of files) {
    assert.equal(bytes.readUInt32LE(record), 0x02014b50)
    const offset = bytes.readUInt32LE(record + 42)
    assert.equal(bytes.readUInt32LE(offset), 0x04034b50)
    assert.equal(bytes.readUInt32LE(record + 16), crc)
    assert.equal(bytes.readUInt32LE(offset + 14), crc)
    const size = bytes.readUInt16LE(record + 28)
    const start = offset + 30 + size
    assert.equal(bytes.toString('utf8', record + 46, record + 46 + size), name)
    assert.equal(bytes.toString('utf8', start, start + bytes.readUInt32LE(offset + 18)), str)
    record += 46 + size
  }
  assert.equal(record, end)
})

test('ZIP paths stay relative and unique', () => {
  for (const name of ['../gain.crm', '/gain.crm', 'dir/../gain.crm', '..\\gain.crm', 'gain.crm'])
    assert.throws(() => zip([{ name: 'gain.crm', str: '' }, { name, str: '' }]), /archive path/)
})
