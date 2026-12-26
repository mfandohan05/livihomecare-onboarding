import { useState } from 'react'
import { HelpCircle } from 'lucide-react'

export default function HelpTip({ children, label = 'What does this mean?' }) {
    const [open, setOpen] = useState(false)

    return (
        <div className="inline-block w-full">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className="inline-flex items-center gap-1 text-xs text-[var(--primary-color)] hover:underline"
            >
                <HelpCircle className="w-3.5 h-3.5" />
                {label}
            </button>
            {open && (
                <div className="mt-2 rounded-lg bg-[var(--secondary-bg)] p-3 text-xs text-[var(--hover-color)] space-y-2">
                    {children}
                </div>
            )}
        </div>
    )
}
