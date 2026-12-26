import { SMS_STATUS_LABELS } from '@/lib/smsConsent'

const styles = {
    subscribed: 'text-[#577C09] bg-[#E8F0D0]',
    not_subscribed: 'text-muted-foreground bg-muted',
    opted_out: 'text-red-700 bg-red-50',
}

export default function SmsStatusBadge({ status }) {
    if (!status) return <span className="text-xs text-muted-foreground">Status unavailable</span>
    return (
        <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${styles[status]}`}>
            {SMS_STATUS_LABELS[status]}
        </span>
    )
}
