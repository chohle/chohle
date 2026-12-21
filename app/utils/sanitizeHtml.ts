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

let hooked = false
function ensureHooks() {
  if (hooked) return
  hooked = true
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
