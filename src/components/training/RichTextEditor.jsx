import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { Extension } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { TextStyleKit } from '@tiptap/extension-text-style'
import TextAlign from '@tiptap/extension-text-align'
import {
    AlignCenter,
    AlignJustify,
    AlignLeft,
    AlignRight,
    Baseline,
    Bold,
    ChevronDown,
    Highlighter,
    IndentDecrease,
    IndentIncrease,
    Italic,
    Link as LinkIcon,
    List,
    ListOrdered,
    Redo2,
    Strikethrough,
    Underline,
    Undo2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { RICH_TEXT_LINK, toEditorHtml } from '@/lib/richText'
import { cleanPastedHtml } from '@/lib/richTextPaste'

const MAX_INDENT = 6
const INDENTABLE = ['paragraph', 'heading']

const changeIndent = (delta) => ({ state, tr, dispatch }) => {
    const { from, to } = state.selection
    let changed = false
    state.doc.nodesBetween(from, to, (node, pos) => {
        if (node.type.name === 'bulletList' || node.type.name === 'orderedList') return false
        if (!INDENTABLE.includes(node.type.name)) return true
        const indent = Math.min(MAX_INDENT, Math.max(0, node.attrs.indent + delta))
        if (indent !== node.attrs.indent) {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent })
            changed = true
        }
        return false
    })
    if (changed && dispatch) dispatch(tr)
    return changed
}

const indentContent = (editor, delta) => {
    if (editor.isActive('listItem')) {
        const chain = editor.chain().focus()
        return delta > 0 ? chain.sinkListItem('listItem').run() : chain.liftListItem('listItem').run()
    }
    return editor.chain().focus().command(changeIndent(delta)).run()
}

const Indent = Extension.create({
    name: 'indent',
    addGlobalAttributes() {
        return [{
            types: INDENTABLE,
            attributes: {
                indent: {
                    default: 0,
                    parseHTML: (element) => Math.min(MAX_INDENT, Number(element.getAttribute('data-indent')) || 0),
                    renderHTML: ({ indent }) => (indent ? { 'data-indent': indent } : {}),
                },
            },
        }]
    },
    addKeyboardShortcuts() {
        return {
            'Mod-]': () => {
                indentContent(this.editor, 1)
                return true
            },
            'Mod-[': () => {
                indentContent(this.editor, -1)
                return true
            },
        }
    },
})

const extensions = [
    StarterKit.configure({
        heading: { levels: [2, 3] },
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: {
            openOnClick: false,
            defaultProtocol: 'https',
            isAllowedUri: (url, context) => context.defaultValidate(url) && !/^\s*(javascript|data|vbscript):/i.test(url),
        },
    }),
    TextStyleKit.configure({ fontFamily: false, lineHeight: false }),
    TextAlign.configure({ types: INDENTABLE }),
    Indent,
]

const BLOCK_STYLES = [
    { label: 'Normal text', level: 0 },
    { label: 'Heading', level: 2 },
    { label: 'Subheading', level: 3 },
]

const FONT_SIZES = [
    { label: 'Small', value: '12px' },
    { label: 'Default', value: '' },
    { label: '16', value: '16px' },
    { label: '18', value: '18px' },
    { label: '24', value: '24px' },
    { label: '30', value: '30px' },
]

const TEXT_COLORS = [
    { label: 'Default', value: '' },
    { label: 'Gray', value: '#6b7280' },
    { label: 'Red', value: '#dc2626' },
    { label: 'Orange', value: '#c2410c' },
    { label: 'Green', value: '#577c09' },
    { label: 'Blue', value: '#1d4ed8' },
    { label: 'Navy', value: '#022a69' },
    { label: 'Purple', value: '#7e22ce' },
]

const HIGHLIGHT_COLORS = [
    { label: 'None', value: '' },
    { label: 'Yellow', value: '#fef08a' },
    { label: 'Green', value: '#d9f99d' },
    { label: 'Blue', value: '#bfdbfe' },
    { label: 'Pink', value: '#fbcfe8' },
    { label: 'Orange', value: '#fed7aa' },
]

const ALIGNMENTS = [
    { value: 'left', label: 'Align left', icon: AlignLeft },
    { value: 'center', label: 'Align center', icon: AlignCenter },
    { value: 'right', label: 'Align right', icon: AlignRight },
    { value: 'justify', label: 'Justify', icon: AlignJustify },
]

function ToolButton({ label, active, onClick, disabled, children }) {
    return (
        <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            aria-pressed={active}
            title={label}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClick}
            className={active ? 'bg-[var(--secondary-bg)] text-[var(--hover-color)] hover:bg-[var(--secondary-bg)]' : ''}
        >
            {children}
        </Button>
    )
}

function ToolMenu({ label, trigger, options, current, onSelect, editor }) {
    const selected = useRef(false)

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="sm" aria-label={label} title={label} className="gap-1 px-2">
                    {trigger}
                    <ChevronDown className="size-3 text-muted-foreground" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
                className="min-w-40"
                onCloseAutoFocus={(e) => {
                    if (!selected.current) return
                    selected.current = false
                    e.preventDefault()
                    editor.commands.focus()
                }}
            >
                {options.map((option) => (
                    <DropdownMenuItem
                        key={option.label}
                        aria-current={option.value === current || undefined}
                        className={option.value === current ? 'font-semibold' : ''}
                        onSelect={() => {
                            selected.current = true
                            onSelect(option.value)
                        }}
                    >
                        {option.swatch && (
                            <span
                                aria-hidden="true"
                                className="size-4 rounded-full border border-border"
                                style={{ backgroundColor: option.value || 'transparent' }}
                            />
                        )}
                        {option.label}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

const Divider = () => <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />

function Toolbar({ editor, linkOpen, onToggleLink }) {
    const ref = useRef(null)
    const tabStop = useRef(null)
    const items = () => [...ref.current.querySelectorAll('button:not(:disabled)')]

    const setTabStop = (target) => {
        tabStop.current = target
        ref.current.querySelectorAll('button').forEach((button) => {
            button.tabIndex = button === target ? 0 : -1
        })
    }

    useEffect(() => {
        const enabled = items()
        setTabStop(enabled.includes(tabStop.current) ? tabStop.current : enabled[0])
    })

    const handleKeyDown = (e) => {
        const enabled = items()
        const index = enabled.indexOf(document.activeElement)
        if (index === -1) return
        const next = {
            ArrowRight: (index + 1) % enabled.length,
            ArrowLeft: (index - 1 + enabled.length) % enabled.length,
            Home: 0,
            End: enabled.length - 1,
        }[e.key]
        if (next === undefined) return
        e.preventDefault()
        enabled[next].focus()
    }

    const handleFocus = (e) => {
        if (ref.current.contains(e.target)) setTabStop(e.target)
    }

    const textStyle = editor.getAttributes('textStyle')
    const level = editor.isActive('heading') ? editor.getAttributes('heading').level : 0
    const size = FONT_SIZES.find((option) => option.value === (textStyle.fontSize || ''))

    const setStyle = (value) => {
        const chain = editor.chain().focus()
        if (value) chain.setHeading({ level: value }).unsetFontSize().run()
        else chain.setParagraph().run()
    }
    const setFontSize = (value) => {
        const chain = editor.chain().focus()
        if (value) chain.setFontSize(value).run()
        else chain.unsetFontSize().run()
    }
    const setColor = (value) => {
        const chain = editor.chain().focus()
        if (value) chain.setColor(value).run()
        else chain.unsetColor().run()
    }
    const setHighlight = (value) => {
        const chain = editor.chain().focus()
        if (value) chain.setBackgroundColor(value).run()
        else chain.unsetBackgroundColor().run()
    }

    return (
        <div
            ref={ref}
            role="toolbar"
            aria-label="Text formatting"
            onKeyDown={handleKeyDown}
            onFocus={handleFocus}
            className="flex flex-wrap items-center gap-0.5 border-b border-border bg-muted/30 p-1.5"
        >
            <ToolMenu
                editor={editor}
                label="Text style"
                trigger={<span className="w-20 text-left text-xs">{BLOCK_STYLES.find((s) => s.level === level)?.label}</span>}
                options={BLOCK_STYLES.map((s) => ({ label: s.label, value: s.level }))}
                current={level}
                onSelect={setStyle}
            />
            <ToolMenu
                editor={editor}
                label="Font size"
                trigger={<span className="w-11 text-left text-xs">{size?.label || 'Size'}</span>}
                options={FONT_SIZES}
                current={textStyle.fontSize || ''}
                onSelect={setFontSize}
            />
            <Divider />
            <ToolButton label="Bold" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
                <Bold />
            </ToolButton>
            <ToolButton label="Italic" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}>
                <Italic />
            </ToolButton>
            <ToolButton label="Underline" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}>
                <Underline />
            </ToolButton>
            <ToolButton label="Strikethrough" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}>
                <Strikethrough />
            </ToolButton>
            <ToolMenu
                editor={editor}
                label="Text color"
                trigger={<Baseline style={{ color: textStyle.color }} />}
                options={TEXT_COLORS.map((c) => ({ ...c, swatch: true }))}
                current={textStyle.color || ''}
                onSelect={setColor}
            />
            <ToolMenu
                editor={editor}
                label="Highlight color"
                trigger={<Highlighter className="rounded-sm" style={{ backgroundColor: textStyle.backgroundColor }} />}
                options={HIGHLIGHT_COLORS.map((c) => ({ ...c, swatch: true }))}
                current={textStyle.backgroundColor || ''}
                onSelect={setHighlight}
            />
            <Divider />
            <ToolButton label="Bulleted list" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>
                <List />
            </ToolButton>
            <ToolButton label="Numbered list" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
                <ListOrdered />
            </ToolButton>
            <ToolButton label="Decrease indent" onClick={() => indentContent(editor, -1)}>
                <IndentDecrease />
            </ToolButton>
            <ToolButton label="Increase indent" onClick={() => indentContent(editor, 1)}>
                <IndentIncrease />
            </ToolButton>
            <Divider />
            {ALIGNMENTS.map(({ value, label, icon: Icon }) => (
                <ToolButton
                    key={value}
                    label={label}
                    active={editor.isActive({ textAlign: value })}
                    onClick={() => editor.chain().focus().setTextAlign(value).run()}
                >
                    <Icon />
                </ToolButton>
            ))}
            <Divider />
            <ToolButton label="Link" active={linkOpen || editor.isActive('link')} onClick={onToggleLink}>
                <LinkIcon />
            </ToolButton>
            <ToolButton label="Undo" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}>
                <Undo2 />
            </ToolButton>
            <ToolButton label="Redo" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}>
                <Redo2 />
            </ToolButton>
        </div>
    )
}

function LinkBar({ editor, onClose }) {
    const existing = editor.getAttributes('link').href || ''
    const [url, setUrl] = useState(existing)
    const [error, setError] = useState('')

    const apply = () => {
        const value = url.trim()
        if (!value) return remove()
        const href = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`
        if (!RICH_TEXT_LINK.test(href)) {
            setError('Use a web address, mailto: or tel: link.')
            return
        }
        if (editor.state.selection.empty && !editor.isActive('link')) {
            editor.chain().focus().insertContent({ type: 'text', text: value, marks: [{ type: 'link', attrs: { href } }] }).run()
        } else {
            editor.chain().focus().extendMarkRange('link').setLink({ href }).run()
        }
        onClose()
    }

    const remove = () => {
        editor.chain().focus().extendMarkRange('link').unsetLink().run()
        onClose()
    }

    const handleKeyDown = (e) => {
        if (e.key === 'Enter') {
            e.preventDefault()
            apply()
        }
        if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
            editor.commands.focus()
        }
    }

    return (
        <div className="border-b border-border p-2 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
                <Input
                    autoFocus
                    value={url}
                    onChange={(e) => { setUrl(e.target.value); setError('') }}
                    onKeyDown={handleKeyDown}
                    aria-label="Link address"
                    placeholder="https://example.com"
                    className="h-8 flex-1 min-w-48"
                />
                <Button type="button" size="sm" onClick={apply} className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white">
                    Apply
                </Button>
                {existing && (
                    <Button type="button" variant="outline" size="sm" onClick={remove}>Remove link</Button>
                )}
                <Button type="button" variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
            </div>
            {error && <p role="alert" className="text-xs text-red-500">{error}</p>}
        </div>
    )
}

export default function RichTextEditor({ value, onChange, label }) {
    const [linkOpen, setLinkOpen] = useState(false)
    const onChangeRef = useRef(onChange)

    useEffect(() => {
        onChangeRef.current = onChange
    })

    const editor = useEditor({
        extensions,
        content: toEditorHtml(value),
        shouldRerenderOnTransaction: true,
        editorProps: {
            attributes: {
                role: 'textbox',
                'aria-multiline': 'true',
                'aria-label': label,
                class: 'rich-text min-h-36 max-h-96 overflow-y-auto px-3 py-2 outline-none',
            },
            transformPastedHTML: cleanPastedHtml,
        },
        onUpdate: ({ editor }) => onChangeRef.current(editor.isEmpty ? '' : editor.getHTML().replace(/(<p><\/p>)+$/, '')),
    })

    useEffect(() => {
        editor?.setOptions({
            editorProps: {
                ...editor.options.editorProps,
                attributes: { ...editor.options.editorProps.attributes, 'aria-label': label },
            },
        })
    }, [editor, label])

    if (!editor) return null

    return (
        <div className="overflow-hidden rounded-lg border border-border bg-white focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
            <Toolbar editor={editor} linkOpen={linkOpen} onToggleLink={() => setLinkOpen((open) => !open)} />
            {linkOpen && <LinkBar editor={editor} onClose={() => setLinkOpen(false)} />}
            <EditorContent editor={editor} />
        </div>
    )
}
