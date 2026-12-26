const FONT_SIZES = [12, 16, 18, 24, 30]
const PX_PER_UNIT = { px: 1, pt: 4 / 3, in: 96, cm: 37.8, mm: 3.78, em: 14, rem: 16 }

const toPx = (value) => {
    const match = /^(-?[\d.]+)(px|pt|in|cm|mm|em|rem)$/.exec((value || '').trim())
    return match ? Number(match[1]) * PX_PER_UNIT[match[2]] : null
}

const snapFontSize = (value) => {
    const px = toPx(value)
    if (px === null || (px >= 13 && px <= 16.5)) return ''
    const nearest = FONT_SIZES.reduce((best, size) => (Math.abs(size - px) < Math.abs(best - px) ? size : best))
    return `${nearest}px`
}

const channels = (value) => {
    const match = /^rgba?\(([^)]+)\)$/.exec(value)
    return match ? match[1].split(',').map(Number) : null
}

const isDefaultTextColor = (value) => {
    if (['black', 'white', 'windowtext', 'inherit', 'initial'].includes(value)) return true
    const rgb = channels(value)
    if (!rgb) return false
    const [r, g, b] = rgb
    return Math.max(r, g, b) <= 40 || Math.min(r, g, b) >= 245
}

const isBlankBackground = (value) => {
    if (['white', 'transparent', 'window', 'inherit', 'initial'].includes(value)) return true
    const rgb = channels(value)
    if (!rgb) return false
    return rgb[3] === 0 || Math.min(rgb[0], rgb[1], rgb[2]) >= 245
}

const rename = (element, tag) => {
    const next = element.ownerDocument.createElement(tag)
    for (const { name, value } of [...element.attributes]) next.setAttribute(name, value)
    next.append(...element.childNodes)
    element.replaceWith(next)
}

const wordListInfo = (element) => {
    const match = /mso-list:\s*(l\d+)\s+level(\d+)/i.exec(element.getAttribute('style') || '')
    return match ? { id: match[1], level: Number(match[2]) } : null
}

const takeWordMarker = (element) => {
    const markers = [...element.querySelectorAll('[style]')].filter((node) =>
        /mso-list:\s*ignore/i.test(node.getAttribute('style'))
    )
    const text = markers.map((node) => node.textContent).join('').trim()
    markers.forEach((node) => node.remove())
    return /^(\d+|[a-z]|[ivxlc]+)[.)]$/i.test(text) ? 'ol' : 'ul'
}

const convertWordLists = (doc) => {
    const items = [...doc.body.querySelectorAll('p, h1, h2, h3, h4, h5, h6')].filter(wordListInfo)
    let stack = []
    let previous = null
    let listId = null

    for (const item of items) {
        const { id, level } = wordListInfo(item)
        const type = takeWordMarker(item)
        const continues = previous && item.previousElementSibling === previous && (listId === id || level > 1)
        if (!continues) stack = []
        listId = id

        while (stack.length > level) stack.pop()
        if (stack.length === level && stack[level - 1].tagName.toLowerCase() !== type && level > 1) stack.pop()

        while (stack.length < level) {
            const list = doc.createElement(type)
            const parent = stack[stack.length - 1]
            if (parent) (parent.lastElementChild || parent.appendChild(doc.createElement('li'))).append(list)
            else item.before(list)
            stack.push(list)
        }

        if (stack[0].tagName.toLowerCase() !== type && level === 1) {
            const list = doc.createElement(type)
            item.before(list)
            stack = [list]
        }

        const li = doc.createElement('li')
        const paragraph = doc.createElement('p')
        paragraph.append(...item.childNodes)
        li.append(paragraph)
        stack[stack.length - 1].append(li)
        previous = stack[0]
        item.remove()
    }
}

const normalizeStyles = (element) => {
    const { style } = element
    const raw = element.getAttribute('style') || ''

    const highlight = /mso-highlight:\s*([a-z]+)/i.exec(raw)
    if (highlight) style.backgroundColor = highlight[1]

    if (style.backgroundColor && isBlankBackground(style.backgroundColor)) style.backgroundColor = ''
    if (style.color && isDefaultTextColor(style.color) && !style.backgroundColor) style.color = ''

    if (style.fontSize) style.fontSize = /^H[1-6]$/.test(element.tagName) || element.closest('h1, h2, h3, h4, h5, h6')
        ? ''
        : snapFontSize(style.fontSize)

    if (/^(P|H[1-6])$/.test(element.tagName) && !element.closest('li') && !element.hasAttribute('data-indent')) {
        const indent = Math.min(6, Math.round((toPx(style.marginLeft) || 0) / 48))
        if (indent > 0) element.setAttribute('data-indent', String(indent))
    }
}

export function cleanPastedHtml(html) {
    const doc = new DOMParser().parseFromString(html, 'text/html')

    doc.body.querySelectorAll('script, style, meta, link, title, iframe, object, img, svg').forEach((node) => node.remove())
    convertWordLists(doc)
    doc.body.querySelectorAll('[style]').forEach(normalizeStyles)
    doc.body.querySelectorAll('h1').forEach((node) => rename(node, 'h2'))
    doc.body.querySelectorAll('h4, h5, h6').forEach((node) => rename(node, 'h3'))
    doc.body.querySelectorAll('tr').forEach((row) => {
        const paragraph = doc.createElement('p')
        ;[...row.children].forEach((cell, i) => {
            if (i > 0) paragraph.append(' | ')
            paragraph.append(cell.textContent.trim())
        })
        row.replaceWith(paragraph)
    })
    doc.body.querySelectorAll('table, tbody, thead, tfoot').forEach((node) => node.replaceWith(...node.childNodes))

    return doc.body.innerHTML
}
