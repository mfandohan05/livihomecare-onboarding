import { Loader2, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'

export default function ReviewPanel({ title, rows, onBack, onConfirm, submitting, error }) {
    return (
        <div className="space-y-6">
            <div>
                <h3 className="text-base font-semibold">Review your {title}</h3>
                <p className="text-sm text-muted-foreground mt-1">
                    Please check everything below. When you submit, your signed form is created. Changing it afterward means re-entering the whole form.
                </p>
            </div>

            <div className="rounded-lg border border-border divide-y">
                {rows.map((row) => (
                    <div key={row.label} className="flex justify-between gap-4 px-4 py-2.5 text-sm">
                        <span className="text-muted-foreground">{row.label}</span>
                        <span className="font-medium text-right break-words">{row.value || '—'}</span>
                    </div>
                ))}
            </div>

            {error && (
                <div className="flex gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>{error}</p>
                </div>
            )}

            <div className="flex gap-3">
                <Button type="button" variant="outline" onClick={onBack} disabled={submitting}>Go back and edit</Button>
                <Button type="button" onClick={onConfirm} disabled={submitting} className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white px-8">
                    {submitting ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Submitting...</> : 'Confirm & submit'}
                </Button>
            </div>
        </div>
    )
}
