import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { loadSmsStatus, SMS_CHANGED_EVENT } from '@/lib/smsConsent'

export default function SmsSignupBanner({ caregiver, preview }) {
    const navigate = useNavigate()
    const storageKey = `sms-banner-dismissed:${caregiver.id}`
    const [result, setResult] = useState(preview)
    const [dismissed, setDismissed] = useState(() => !preview && localStorage.getItem(storageKey) === '1')

    useEffect(() => {
        if (preview || dismissed) return
        let cancelled = false
        const load = () => loadSmsStatus(caregiver.company_id).then((data) => {
            if (!cancelled) setResult(data)
        })
        load()
        window.addEventListener(SMS_CHANGED_EVENT, load)
        return () => {
            cancelled = true
            window.removeEventListener(SMS_CHANGED_EVENT, load)
        }
    }, [caregiver.company_id, dismissed, preview])

    const eligible = result?.status === 'not_subscribed'
        && !['subscribed', 'opted_out'].includes(result.employerStatus)
    if (dismissed || !eligible) return null

    const dismiss = () => {
        localStorage.setItem(storageKey, '1')
        setDismissed(true)
    }

    const signUp = () => {
        if (!preview) navigate('/my-profile')
        setTimeout(() => document.getElementById('text-messages')?.scrollIntoView({ behavior: 'smooth' }), 100)
    }

    return (
        <aside className="mb-4 rounded-xl bg-[var(--secondary-bg)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
                <MessageSquare className="size-5 mt-0.5 shrink-0 text-[var(--primary-color)]" aria-hidden="true" />
                <p className="text-sm text-[var(--hover-color)]">
                    {result.employerAvailable
                        ? 'Hey, by the way: want texts about shifts you can take, reminders and other important information?'
                        : 'Hey, by the way: want text reminders about your documents and training?'}
                </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
                <Button size="sm" onClick={signUp} className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white">
                    Sign up
                </Button>
                <Button size="sm" variant="ghost" onClick={dismiss}>Not now</Button>
            </div>
        </aside>
    )
}
