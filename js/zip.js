function crc32(bytes) {
  let crc = -1
  for (const byte of bytes) {
    crc ^= byte
    for (let i = 0; i < 8; i++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return ~crc
}

// Store small UTF-8 text files without compression.
export function zip(files) {
  const encoder = new TextEncoder()
  const entries = [], directory = []
  const names = new Set()
  let offset = 0
  for (const { name, str } of files) {
    const path = encoder.encode(name)
    if (path.length > 65535 || /[\\:\0]/.test(name) ||
        name.split('/').some(s => !s || s === '.' || s === '..') || names.has(name))
      throw new Error('Invalid or duplicate archive path: ' + name)
    names.add(name)
    const data = encoder.encode(str)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x800, true) // UTF-8
    local.setUint16(12, 0x21, true) // 1980-01-01
    local.setUint32(14, crc32(data), true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, path.length, true)
    entries.push(local, path, data)

    const record = new DataView(new ArrayBuffer(46))
    record.setUint32(0, 0x02014b50, true)
    record.setUint16(4, 20, true)
    new Uint8Array(record.buffer, 6).set(new Uint8Array(local.buffer, 4))
    record.setUint32(42, offset, true)
    directory.push(record, path)
    offset += local.byteLength + path.length + data.length
  }

  const index = new Blob(directory)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, index.size, true)
  end.setUint32(16, offset, true)
  return new Blob([...entries, index, end], { type: 'application/zip' })
}
