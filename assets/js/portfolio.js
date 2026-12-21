// Only the homepage uses the gallery, quick previews and section navigation.
(() => {
  const work = document.querySelector('.projects')
  const switches = document.querySelectorAll('[data-layout]')
  for (const button of switches) {
    button.onclick = () => {
      work.classList.toggle('as-list', button.dataset.layout === 'list')
      for (const item of switches) item.setAttribute('aria-pressed', item === button)
    }
  }
  for (const button of document.querySelectorAll('[data-dialog]')) {
    const preview = document.getElementById(button.dataset.dialog)
    button.onclick = () => {
      preview.showModal()
      preview.scrollTop = 0
    }
    preview.querySelector('[data-close]').onclick = () => preview.close()
    preview.onclick = e => {
      if (e.target === preview || e.target.closest('a')) preview.close()
    }
  }

  const links = [...document.querySelectorAll('#primaryNav a')]
  const sections = links.map(link => document.querySelector(link.hash))
  const nav = document.getElementById('primaryNav')
  const menu = document.getElementById('navToggle')
  document.addEventListener('click', event => {
    if (menu.contains(event.target)) return
    if (nav.classList.contains('is-open') && !nav.contains(event.target)) menu.click()
    menu.setAttribute('aria-label', '展开导航')
  })
  function highlight() {
    const index = sections.findLastIndex(section => section.getBoundingClientRect().top <= 140)
    const active = window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2 ? links.length - 1 : Math.max(0,index)
    if (links[active].hasAttribute('aria-current')) return
    for (const link of links) link.removeAttribute('aria-current')
    links[active].setAttribute('aria-current','location')
  }
  addEventListener('scroll',highlight,{passive:true})
  addEventListener('resize',highlight)
  highlight()
})()
