import { MessageSquare } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import LegalLinks from '@/components/sms/LegalLinks'
import { NOTIFICATION_DISCLOSURE } from '@/lib/smsConsent'
import companyLogo from '@/assets/logo.png'

export default function SmsConsentSection({
    id = 'smsConsent',
    checked,
    onCheckedChange,
    disabled = false,
    error,
    notice,
    heading = 'Text Message Notifications',
    disclosure = NOTIFICATION_DISCLOSURE,
    optionalText = 'SMS notifications are optional. You can continue onboarding without subscribing.',
}) {
    return (
        <section aria-labelledby={`${id}-heading`} className="rounded-xl border border-border bg-muted/30 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <MessageSquare className="size-4 shrink-0 text-[var(--primary-color)]" aria-hidden="true" />
                    <h3 id={`${id}-heading`} className="text-sm font-semibold">{heading}</h3>
                </div>
                <img src={companyLogo} alt="Ready, Set, Onboard!" className="h-8 w-auto shrink-0" />
            </div>

            <div className="mt-3 flex items-start gap-3">
                <Checkbox
                    id={id}
                    checked={checked}
                    onCheckedChange={(value) => onCheckedChange(value === true)}
                    disabled={disabled}
                    aria-invalid={!!error}
                    aria-describedby={`${id}-optional`}
                    className="mt-0.5"
                />
                <Label htmlFor={id} className="block text-sm font-normal leading-relaxed select-text">
                    {disclosure}
                </Label>
            </div>

            <div className="mt-3 space-y-1.5 pl-8">
                <LegalLinks className="text-sm text-[var(--primary-color)]" />
                <p id={`${id}-optional`} className="text-xs text-muted-foreground">
                    {optionalText}
                </p>
                {notice && <p className="text-xs font-medium text-amber-700">{notice}</p>}
                {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
            </div>
        </section>
    )
}
