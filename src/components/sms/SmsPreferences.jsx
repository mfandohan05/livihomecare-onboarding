import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import SmsConsentSection from '@/components/sms/SmsConsentSection'
import SmsStatusBadge from '@/components/sms/SmsStatusBadge'
import { employerDisclosure, loadSmsStatus, saveEmployerConsent, saveSmsConsent, SMS_CHANGED_EVENT } from '@/lib/smsConsent'
import { normalizePhoneE164 } from '@/lib/smsText'
import { formatPhone } from '@/lib/formUtils'

export default function SmsPreferences({ caregiver, companyName, preview }) {
    const [phone, setPhone] = useState(() => formatPhone(caregiver.phone))
    const [savedPhone, setSavedPhone] = useState(() => formatPhone(caregiver.phone))
    const [result, setResult] = useState(preview)
    const [checked, setChecked] = useState(false)
    const [employerChecked, setEmployerChecked] = useState(false)
    const [error, setError] = useState(null)
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        if (preview) return
        let cancelled = false
        loadSmsStatus(caregiver.company_id).then((data) => {
            if (cancelled) return
            setResult(data)
            setChecked(data?.status === 'subscribed')
            setEmployerChecked(data?.employerStatus === 'subscribed')
        })
        return () => { cancelled = true }
    }, [caregiver.company_id, preview])

    const samePhone = normalizePhoneE164(phone) === normalizePhoneE164(savedPhone)
    const subscribed = result?.status === 'subscribed'
    const blocked = !!result?.blocked && samePhone
    const employerSubscribed = result?.employerStatus === 'subscribed'

    const changePhone = (value) => {
        const next = formatPhone(value)
        setPhone(next)
        setError(null)
        const matchesSaved = normalizePhoneE164(next) === normalizePhoneE164(savedPhone)
        setChecked(matchesSaved && subscribed)
        setEmployerChecked(matchesSaved && employerSubscribed)
    }

    const toggle = (value) => {
        if (value && !normalizePhoneE164(phone)) {
            setError('Enter a valid US mobile number to receive text messages.')
            return
        }
        setError(null)
        setChecked(value)
    }

    const toggleEmployer = (value) => {
        if (value && !normalizePhoneE164(phone)) {
            setError('Enter a valid US mobile number to receive text messages.')
            return
        }
        setError(null)
        setEmployerChecked(value)
    }

    const save = async (consent, employerConsent) => {
        setSaving(true)
        setError(null)
        let data = await saveSmsConsent({ companyId: caregiver.company_id, consent, phone, source: 'profile' })
        if (data.ok && data.employerAvailable) {
            data = await saveEmployerConsent({ companyId: caregiver.company_id, consent: employerConsent, phone })
        }
        setSaving(false)

        if (!data.ok) {
            setError(data.error || 'Could not save your preference. Please try again.')
            if (data.blocked) {
                setChecked(false)
                setEmployerChecked(false)
            }
            return
        }

        const next = formatPhone(data.currentPhone)
        setPhone(next)
        setSavedPhone(next)
        setResult(data)
        setChecked(data.status === 'subscribed')
        setEmployerChecked(data.employerStatus === 'subscribed')
        window.dispatchEvent(new Event(SMS_CHANGED_EVENT))
        toast.success('Text message preferences saved.')
    }

    return (
        <div id="text-messages" className="bg-white rounded-xl border border-border p-6 sm:p-8 shadow-sm space-y-4 scroll-mt-4">
            <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold">Text message preferences</h2>
                {result === undefined
                    ? <span className="text-xs text-muted-foreground">Loading...</span>
                    : <SmsStatusBadge status={result?.status} />}
            </div>

            <form onSubmit={(e) => { e.preventDefault(); save(checked, employerChecked) }} className="space-y-4">
                <div className="space-y-2">
                    <Label htmlFor="profilePhone">Mobile phone number</Label>
                    <Input
                        id="profilePhone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="(704) 555-0123"
                        value={phone}
                        onChange={(e) => changePhone(e.target.value)}
                    />
                </div>

                <SmsConsentSection
                    id="profileSmsConsent"
                    checked={checked}
                    onCheckedChange={toggle}
                    disabled={!result || blocked}
                    error={error}
                    optionalText="Optional. You can change this at any time."
                    notice={
                        blocked
                            ? 'This number replied STOP. Reply START to our last text message, then subscribe again here.'
                            : !samePhone
                                ? 'Your number changed. Check the box to receive texts at the new number.'
                                : null
                    }
                />

                {result?.employerAvailable && (
                    <SmsConsentSection
                        id="employerSmsConsent"
                        heading={`Shifts and updates from ${companyName || 'your employer'}`}
                        disclosure={employerDisclosure(companyName)}
                        optionalText="Optional and separate from the notifications above. Not a condition of employment."
                        checked={employerChecked}
                        onCheckedChange={toggleEmployer}
                        disabled={blocked}
                    />
                )}

                <div className="flex flex-wrap gap-2">
                    <Button
                        type="submit"
                        disabled={saving || !result}
                        className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white"
                    >
                        {saving ? 'Saving...' : 'Save preferences'}
                    </Button>
                    {(subscribed || employerSubscribed) && (
                        <Button type="button" variant="outline" disabled={saving} onClick={() => save(false, false)}>
                            Unsubscribe from all
                        </Button>
                    )}
                </div>
            </form>
        </div>
    )
}
