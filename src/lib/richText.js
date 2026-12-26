import DOMPurify from 'dompurify'
import {
    RICH_TEXT_INDENT,
    RICH_TEXT_LINK,
    RICH_TEXT_STYLES,
    RICH_TEXT_TAGS,
    isRichText,
} from '../../supabase/functions/_shared/richTextPolicy.js'

export { RICH_TEXT_LINK, isRichText }

const purifier = DOMPurify(window)

purifier.addHook('afterSanitizeAttributes', (node) => {
    if (node.hasAttribute('style')) {
        const kept = Object.entries(RICH_TEXT_STYLES)
            .map(([property, pattern]) => {
                const value = node.style.getPropertyValue(property)
                return value && pattern.test(value) ? `${property}: ${value}` : null
            })
            .filter(Boolean)
        if (kept.length) node.setAttribute('style', kept.join('; '))
        else node.removeAttribute('style')
    }
    if (node.hasAttribute('data-indent') && !RICH_TEXT_INDENT.test(node.getAttribute('data-indent'))) {
        node.removeAttribute('data-indent')
    }
    if (node.nodeName === 'A') {
        if (!RICH_TEXT_LINK.test(node.getAttribute('href') || '')) node.removeAttribute('href')
        node.setAttribute('target', '_blank')
        node.setAttribute('rel', 'noopener noreferrer nofollow')
    }
})

export const sanitizeRichText = (html) =>
    purifier.sanitize(html, {
        ALLOWED_TAGS: RICH_TEXT_TAGS,
        ALLOWED_ATTR: ['style', 'href', 'target', 'rel', 'data-indent'],
        ALLOW_DATA_ATTR: false,
        ALLOW_ARIA_ATTR: false,
        ADD_URI_SAFE_ATTR: ['target', 'rel', 'data-indent'],
        ALLOWED_URI_REGEXP: RICH_TEXT_LINK,
    })

const escapeHtml = (text) =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function toEditorHtml(value) {
    if (!value) return ''
    if (isRichText(value)) return sanitizeRichText(value)
    return value
        .replace(/\r\n?/g, '\n')
        .split(/\n\s*\n/)
        .filter((paragraph) => paragraph.trim())
        .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
        .join('')
}
