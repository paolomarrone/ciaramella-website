import { icon } from '../icons.js'

const links = { learn: 'Learn', reference: 'Reference', library: 'Library', examples: 'Examples', papers: 'Research' }
const page = location.pathname.split('/').pop().split('.')[0]
const root = document.documentElement
const repo = 'https://github.com/paolomarrone/Zampogna'

const nav = document.querySelector('site-nav')
const footer = document.querySelector('site-footer')
if (nav) nav.innerHTML = `
  <nav class="wrap bar" aria-label="Main">
    <a class="brand" href="index.html"><img src="assets/images/logo.svg" alt="" width="34" height="38">Ciaramella</a>
    <div class="links" id="links">
      ${Object.entries(links).map(([id, title]) =>
        `<a href="${id}.html" ${page === id ? 'aria-current="page"' : ''}>${title}</a>`).join('')}
    </div>
    <div class="tools">
      <a class="github" href="${repo}" aria-label="Zampogna on GitHub">${icon('github', 21)}</a>
      <button class="theme" aria-label="Switch theme"></button>
      <a class="button dark" href="webide.html">Playground ${icon('external', 15)}</a>
      <button class="menu" aria-label="Menu" aria-controls="links" aria-expanded="false">${icon('menu',22)}</button>
    </div>
  </nav>`
if (footer) footer.innerHTML = `
  <footer class="wrap">
    <div>Ciaramella by <a href="https://www.orastron.com/">Orastron</a></div>
    <a href="mailto:info@orastron.com">Contact</a>
    <a href="${repo}">Source ${icon('external',13)}</a>
    <a href="https://www.isc.org/licenses/">ISC license</a>
  </footer>`
const toggle = document.querySelector('.theme')
function setTheme(theme) {
  root.dataset.theme = theme
  toggle.innerHTML = icon(theme === 'dark' ? 'sun' : 'moon', 20)
  toggle.title = theme === 'dark' ? 'Use light theme' : 'Use dark theme'
}
let mode
try { mode = localStorage.getItem('theme') } catch {}
setTheme(mode || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
toggle.onclick = () => {
  setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark')
  try { localStorage.setItem('theme', root.dataset.theme) } catch {}
}

const menu = document.querySelector('.menu')
if (menu) {
  menu.onclick = () => {
    const open = document.querySelector('.bar').classList.toggle('expanded')
    menu.setAttribute('aria-expanded', open)
    menu.innerHTML = icon(open ? 'close' : 'menu', 22)
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') menu.click()
  })
}
for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon)
for (const button of document.querySelectorAll('[data-copy]')) {
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(button.querySelector('code').textContent)
      button.querySelector('span').innerHTML = icon('check')
      setTimeout(() => button.querySelector('span').innerHTML = icon('copy'), 1500)
    } catch {
      getSelection().selectAllChildren(button.querySelector('code'))
    }
  }
}

const toc = document.querySelector('.toc')
if (toc) {
  const sections = [...document.querySelectorAll('article[id]')]
  for (const section of sections) {
    const link = document.createElement('a')
    link.href = '#' + section.id
    link.textContent = section.querySelector('h2').textContent
    toc.append(link)
  }
  let active
  function mark() {
    const index = Math.max(0, sections.findLastIndex(s => s.getBoundingClientRect().top <= 132))
    if (active === index) return
    toc.children[active]?.removeAttribute('aria-current')
    toc.children[index]?.setAttribute('aria-current', 'location')
    active = index
  }
  window.addEventListener('scroll', mark, { passive: true })
  mark()
}

if (document.querySelector('[data-compiler]')) {
  const { revision } = await import('../vendor/examples.js')
  document.querySelector('[data-compiler]').href = repo + '/tree/' + revision
}
