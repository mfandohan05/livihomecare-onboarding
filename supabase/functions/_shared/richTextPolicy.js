export const RICH_TEXT_MAX_LENGTH = 100000

export const RICH_TEXT_TAGS = ['p', 'br', 'h2', 'h3', 'ul', 'ol', 'li', 'strong', 'em', 'u', 's', 'span', 'a']

export const RICH_TEXT_STYLES = {
    color: /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i,
    'background-color': /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i,
    'font-size': /^(12|16|18|24|30)px$/,
    'text-align': /^(left|center|right|justify)$/,
}

export const RICH_TEXT_INDENT = /^[1-6]$/

export const RICH_TEXT_LINK = /^(https?:\/\/|mailto:|tel:)/i

export const isRichText = (value) =>
    /^<(p|h2|h3|ul|ol)(\s[^>]*)?>[\s\S]*<\/(p|h2|h3|ul|ol)>$/.test((value || '').trim())
