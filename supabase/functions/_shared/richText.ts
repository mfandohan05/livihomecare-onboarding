import sanitizeHtml from 'npm:sanitize-html@2'
import {
  RICH_TEXT_INDENT,
  RICH_TEXT_LINK,
  RICH_TEXT_STYLES,
  RICH_TEXT_TAGS,
  isRichText,
} from './richTextPolicy.js'

const styles = Object.fromEntries(Object.entries(RICH_TEXT_STYLES).map(([property, pattern]) => [property, [pattern]]))

export function cleanRichText(value: string): string {
  if (!isRichText(value)) return value

  const clean = sanitizeHtml(value, {
    allowedTags: RICH_TEXT_TAGS,
    allowedAttributes: {
      '*': ['style', 'data-indent'],
      a: ['href', 'target', 'rel'],
    },
    allowedStyles: { '*': styles },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    transformTags: {
      '*': (tagName: string, attribs: Record<string, string>) => {
        const next = { ...attribs }
        if (next['data-indent'] && !RICH_TEXT_INDENT.test(next['data-indent'])) delete next['data-indent']
        if (tagName === 'a') {
          if (next.href && !RICH_TEXT_LINK.test(next.href)) delete next.href
          next.target = '_blank'
          next.rel = 'noopener noreferrer nofollow'
        }
        return { tagName, attribs: next }
      },
    },
  })

  return clean.replace(/<[^>]*>/g, '').trim() ? clean : ''
}
