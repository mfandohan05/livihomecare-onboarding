import { useEffect, useState } from 'react'
import SmsStatusBadge from '@/components/sms/SmsStatusBadge'
import { loadSmsStatusForAdmin } from '@/lib/smsConsent'

export default function AdminSmsStatus({ caregiverId, phone }) {
    const [result, setResult] = useState(null)

    useEffect(() => {
        let cancelled = false
        loadSmsStatusForAdmin(caregiverId).then((data) => {
            if (!cancelled) setResult({ caregiverId, phone, status: data?.status })
        })
        return () => { cancelled = true }
    }, [caregiverId, phone])

    const current = result && result.caregiverId === caregiverId && result.phone === phone

    return (
        <div className="mt-1.5 flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Text notifications</span>
            {current ? <SmsStatusBadge status={result.status} /> : <span className="text-xs text-muted-foreground">Loading...</span>}
        </div>
    )
}
