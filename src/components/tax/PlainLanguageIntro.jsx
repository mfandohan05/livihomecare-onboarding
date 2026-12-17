import { Info } from 'lucide-react'

export default function PlainLanguageIntro({ title, children }) {
    return (
        <div className="bg-[var(--secondary-bg)] rounded-lg p-4 flex gap-3">
            <Info className="w-5 h-5 text-[var(--primary-color)] shrink-0 mt-0.5" />
            <div className="text-sm text-[var(--hover-color)] space-y-2">
                <p className="font-medium">{title}</p>
                {children}
            </div>
        </div>
    )
}
