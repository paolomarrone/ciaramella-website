const paths = {
  plot: '<path d="M2 12c4 0 6-14 10 0s6 0 10 0"/>',
  undo: '<path d="M3 4v7h7M3 11l4-4a8 8 0 1 1 0 11"/>',
  folder: '<path d="M3 19V5a1 1 0 0 1 1-1h5l2 3h7a1 1 0 0 1 1 1v2M3 19l3-9h16l-3 9z"/>',
  pencil: '<path d="m16 4 4 4M4 20l5-1L21 7a2 2 0 0 0-4-4L5 15z"/>',
  sliders: '<path d="M3 7h3m5 0h10M3 17h10m5 0h3"/><circle cx="8.5" cy="7" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/>',
  collapse: '<path d="m6 9 6 6 6-6"/>',
  graph: '<rect x="2" y="9" width="6" height="6" rx="1"/><path d="M8 12h4m4-7h-4v14h4"/><rect x="16" y="2" width="6" height="6" rx="1"/><rect x="16" y="16" width="6" height="6" rx="1"/>',
  expand: '<path d="M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4"/>',
  fit: '<path d="M7 3H3v4m14-4h4v4M3 17v4h4m14-4v4h-4"/><rect x="7" y="8" width="10" height="8" rx="1.5"/>',
  back: '<path d="M21 12H3m7-7-7 7 7 7"/>',
  play: '<path fill="currentColor" stroke="none" d="M5 3.8q0-2 2-1l14 8.2q1.6 1 0 2L7 21.2q-2 1-2-1z"/>',
  pause: '<path fill="currentColor" stroke="none" d="M5 3h5v18H5zm9 0h5v18h-5z"/>',
  stop: '<rect x="4" y="4" width="16" height="16" rx="2" fill="currentColor" stroke="none"/>',
  bypass: '<rect x="7" y="11" width="7" height="7" rx="1"/><path d="M1 14.5h3V8a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3v6.5h6m-3-3 3 3-3 3"/>',
  external: '<path d="M5 19 19 5M6 5h13v13"/>',
  arrow: '<path d="M3 12h17M13 5l7 7-7 7"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7L12 5M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7L12 19"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M4 16a2 2 0 0 1-1-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  moon: '<path d="M21 13a9 9 0 1 1-10-10 7.5 7.5 0 0 0 10 10Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
  code: '<path d="m7 6-6 6 6 6M17 6l6 6-6 6m-3-15-4 18"/>',
  sound: '<path d="M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  github: '<path stroke="none" fill="currentColor" d="M12 .7a11.6 11.6 0 0 0-3.66 22.6c.58.1.8-.25.8-.56v-2.16c-3.25.71-3.93-1.37-3.93-1.37-.53-1.34-1.3-1.7-1.3-1.7-1.05-.72.08-.71.08-.71 1.17.08 1.79 1.2 1.79 1.2 1.03 1.78 2.71 1.27 3.37.97.1-.76.4-1.27.74-1.56-2.59-.3-5.31-1.3-5.31-5.74 0-1.27.45-2.31 1.19-3.12-.12-.29-.52-1.47.11-3.06 0 0 .98-.31 3.2 1.19a11 11 0 0 1 5.84 0c2.22-1.5 3.2-1.19 3.2-1.19.63 1.59.23 2.77.11 3.06a4.5 4.5 0 0 1 1.19 3.12c0 4.45-2.72 5.44-5.32 5.73.42.36.79 1.07.79 2.16v3.18c0 .31.22.67.8.56A11.6 11.6 0 0 0 12 .7Z"/>'
}

export function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}
