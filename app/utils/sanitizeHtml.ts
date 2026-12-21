import DOMPurify from 'isomorphic-dompurify'

// Inbound email is written by strangers. Scripts are removed by DOMPurify's
// defaults; on top of that we drop everything that could restyle or imitate
// the app around it: <style> (applies to the whole page), form controls (a
// fake "sign in again" box on our own origin), and class/id hooks into the
// app's stylesheet. Inline styles stay, since email layout depends on them;
// the `.inbound-html` wrapper confines them (see main.css).
const FORBID_TAGS = [
  'style',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'option',
  'link',
  'meta',
  'base',
  'iframe',
  'object',
  'embed'
]
const FORBID_ATTR = ['class', 'id', 'name', 'srcset', 'action', 'formaction']

// Attributes that make the browser fetch something as soon as the message is
// shown. A remote address there tells the sender when and from where the
// message was opened, so they are held back until the reader asks for them.
const FETCHING_ATTRS = ['src', 'background', 'poster']
const CSS_URL = /url\s*\([^)]*\)/gi

function isEmbedded(url: string): boolean {
  return /^\s*(data:|cid:)/i.test(url)
}

// Set only for the duration of one sanitizeInboundHtml call (it is synchronous).
let blocking: { count: number } | null = null

let hooked = false
function ensureHooks() {
  if (hooked) return
  hooked = true
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (!blocking) return
    for (const attr of FETCHING_ATTRS) {
      const value = node.getAttribute?.(attr)
      if (value && !isEmbedded(value)) {
        node.removeAttribute(attr)
        blocking.count++
      }
    }
    const style = node.getAttribute?.('style')
    if (style && CSS_URL.test(style)) {
      CSS_URL.lastIndex = 0
      node.setAttribute('style', style.replace(CSS_URL, 'none'))
      blocking.count++
    }
    CSS_URL.lastIndex = 0
  })
  // Links in a message open in a new tab and never get a handle on this one.
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.nodeName === 'A' && node.hasAttribute('href')) {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer nofollow')
    }
  })
}

// Sanitize server-provided HTML (email bodies, previews) before v-html.
export function sanitizeHtml(html: string): string {
  ensureHooks()
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true }, FORBID_TAGS, FORBID_ATTR })
}

// The same for a message someone else wrote: unless `loadRemote` is set,
// images and other content the message would fetch are left out. `blocked`
// says how many, so the view can offer to load them.
export function sanitizeInboundHtml(
  html: string,
  loadRemote: boolean
): { html: string; blocked: number } {
  if (loadRemote) return { html: sanitizeHtml(html), blocked: 0 }
  ensureHooks()
  blocking = { count: 0 }
  try {
    const clean = DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: [...FORBID_TAGS, 'audio', 'video', 'source', 'track'],
      FORBID_ATTR
    })
    return { html: clean, blocked: blocking.count }
  } finally {
    blocking = null
  }
}
