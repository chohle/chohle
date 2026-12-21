// Limits for what an inbound message may occupy in the database and in every
// response that carries it. Mail arrives from strangers: without a limit one
// huge message bloats the database and stalls the pages that list it.
export const MAX_MAIL_HTML_CHARS = 500_000
export const MAX_MAIL_TEXT_CHARS = 200_000
/** How much of a raw message is downloaded: headers and body, not attachments. */
export const MAX_MAIL_SOURCE_BYTES = 2 * 1024 * 1024

const TRUNCATED = '\n\n[…]'

/**
 * An oversized HTML body is dropped rather than cut (half a document renders
 * as garbage) and the text part shown in its place; text is cut at the limit.
 */
export function capMailBody(html: string, text: string): { html: string; text: string } {
  let cappedText =
    text.length > MAX_MAIL_TEXT_CHARS ? text.slice(0, MAX_MAIL_TEXT_CHARS) + TRUNCATED : text
  if (html.length <= MAX_MAIL_HTML_CHARS) return { html, text: cappedText }
  if (!cappedText.trim()) {
    cappedText =
      html
        .slice(0, MAX_MAIL_HTML_CHARS)
        .replace(/<(style|script)[\s\S]*?(<\/\1>|$)/gi, ' ')
        .replace(/<[^>]*>?/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_MAIL_TEXT_CHARS) + TRUNCATED
  }
  return { html: '', text: cappedText }
}

const PREVIEW_CHARS = 400

/**
 * Short plain-text preview of a message for lists. The HTML is turned into
 * text before anything is cut, so a long inline image ahead of the first
 * words cannot swallow them; an unfinished tag at the end is dropped.
 */
export function mailPreview(text: string, html: string): string {
  const source = text.trim()
    ? text
    : html.replace(/<(style|script|head)\b[\s\S]*?(<\/\1>|$)/gi, ' ').replace(/<[^>]*>?/g, ' ')
  return source.replace(/\s+/g, ' ').trim().slice(0, PREVIEW_CHARS)
}
