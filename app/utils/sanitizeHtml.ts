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

// CSS that can make the browser fetch something. Matching the URL itself is a
// losing game (escapes like u\72l(, image-set("…") without url), so a
// declaration that mentions any of these, or uses an escape at all, is dropped
// whole. Plain substring checks: the work is linear in the style's length.
const CSS_FETCHERS = ['url', 'image-set', 'image(', 'src(', 'cross-fade', 'element(', '@import']

function withoutFetchingCss(style: string): { style: string; dropped: number } {
  const kept: string[] = []
  let dropped = 0
  for (const declaration of style.split(';')) {
    const text = declaration.toLowerCase()
    if (text.includes('\\') || CSS_FETCHERS.some((f) => text.includes(f))) dropped++
    else if (declaration.trim()) kept.push(declaration)
  }
  return { style: kept.join(';'), dropped }
}

// Media elements are removed outright while blocking; counted here so the
// reader is still offered to load them.
const MEDIA_TAG = /<(audio|video)\b/gi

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
    if (style) {
      const cleaned = withoutFetchingCss(style)
      if (cleaned.dropped) {
        node.setAttribute('style', cleaned.style)
        blocking.count += cleaned.dropped
      }
    }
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
    return { html: clean, blocked: blocking.count + (html.match(MEDIA_TAG)?.length ?? 0) }
  } finally {
    blocking = null
  }
}
