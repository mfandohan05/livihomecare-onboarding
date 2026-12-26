import { useEffect, useState } from 'react'
import { loadVerificationOptions, sendVerificationCode, verifyVerificationCode } from '@/lib/caregiver'
import LoginShell from '@/components/auth/LoginShell'
import LegalLinks from '@/components/sms/LegalLinks'

function SmsCodeDisclosure({ maskedPhone, action }) {
    return (
        <div id="sms-code-disclosure" className="space-y-2 text-sm text-[var(--lr-text-2)]">
            <p>
                By selecting “{action}”, you agree to receive a one-time text message from Ready, Set, Onboard! with a verification code at <span className="whitespace-nowrap">{maskedPhone}</span>. Message and data rates may apply. Reply STOP to opt out or HELP for help.
            </p>
            <p>This is a one-time code only. It does not sign you up for text message notifications.</p>
            <LegalLinks className="text-[var(--lr-navy)]" />
        </div>
    )
}

export default function VerifyIdentity({ token, firstName, companyName, maskedEmail, imported, onVerified, previewSmsOption, previewChannel }) {
    const [codeSent, setCodeSent] = useState(false)
    const [code, setCode] = useState('')
    const [sending, setSending] = useState(false)
    const [verifying, setVerifying] = useState(false)
    const [cooldown, setCooldown] = useState(0)
    const [error, setError] = useState(null)
    const [channel, setChannel] = useState(previewChannel || 'email')
    const [smsOption, setSmsOption] = useState(previewSmsOption || { smsAvailable: false, maskedPhone: null })

    useEffect(() => {
        if (cooldown <= 0) return
        const id = setTimeout(() => setCooldown(c => c - 1), 1000)
        return () => clearTimeout(id)
    }, [cooldown])

    useEffect(() => {
        if (previewSmsOption) return
        let cancelled = false
        loadVerificationOptions(token).then((options) => {
            if (!cancelled) setSmsOption(options)
        })
        return () => { cancelled = true }
    }, [token, previewSmsOption])

    const handleSend = async () => {
        setSending(true)
        setError(null)
        const result = await sendVerificationCode(token, channel)
        setSending(false)

        if (!result?.success) {
            if (result?.retryAfter) setCooldown(result.retryAfter)
            setError(result?.error || 'We could not send the code. Please try again.')
            return
        }

        setCode('')
        setCodeSent(true)
        setCooldown(30)
    }

    const handleVerify = async (e) => {
        e.preventDefault()
        setVerifying(true)
        setError(null)
        const result = await verifyVerificationCode(token, code)
        setVerifying(false)

        if (!result?.success) {
            setError(result?.error || 'Could not verify the code. Please try again.')
            if (result?.attemptsRemaining === 0) {
                setCodeSent(false)
                setCode('')
            }
            return
        }

        onVerified(result.proof)
    }

    return (
        <LoginShell
            backTo={null}
            title={firstName ? `Welcome, ${firstName}` : 'Welcome'}
            subtitle={`Verify your identity to ${imported ? 'set up your account' : 'start your onboarding'}${companyName ? ` with ${companyName}` : ''}.`}
        >
            {!codeSent ? (
                <div className="space-y-5">
                    {smsOption.smsAvailable ? (
                        <fieldset className="space-y-3">
                            <legend className="mb-3 text-sm font-semibold text-[var(--lr-navy)]">How should we send your code?</legend>
                            {[
                                { value: 'email', title: 'Email', detail: maskedEmail },
                                { value: 'sms', title: 'Text message', detail: smsOption.maskedPhone },
                            ].map((option) => (
                                <label
                                    key={option.value}
                                    className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 ${channel === option.value ? 'border-[var(--lr-navy)] bg-[var(--lr-surface)]' : 'border-[var(--lr-line)]'}`}
                                >
                                    <input
                                        type="radio"
                                        name="channel"
                                        value={option.value}
                                        checked={channel === option.value}
                                        onChange={() => { setChannel(option.value); setError(null) }}
                                        className="mt-1 size-4 accent-[var(--lr-navy)]"
                                    />
                                    <span className="min-w-0">
                                        <span className="block text-sm font-semibold text-[var(--lr-navy)]">{option.title}</span>
                                        <span className="block break-all font-medium text-[var(--lr-text)]">{option.detail}</span>
                                    </span>
                                </label>
                            ))}
                        </fieldset>
                    ) : (
                        <div>
                            <p className="text-sm font-semibold text-[var(--lr-navy)]">Email</p>
                            <p className="mt-1 break-all font-medium text-[var(--lr-text)]">{maskedEmail}</p>
                            <p className="lr-muted mt-1 text-sm">We'll email a 6-digit code to this address.</p>
                        </div>
                    )}

                    {error && <p role="alert" className="lr-error">{error}</p>}

                    {channel === 'sms' && <SmsCodeDisclosure maskedPhone={smsOption.maskedPhone} action="Send Code" />}

                    <button
                        type="button"
                        onClick={handleSend}
                        disabled={sending || cooldown > 0}
                        aria-describedby={channel === 'sms' ? 'sms-code-disclosure' : undefined}
                        className="lr-btn lr-btn-primary w-full"
                    >
                        {sending ? 'Sending...' : cooldown > 0 ? `Send Code (${cooldown}s)` : 'Send Code'}
                    </button>
                </div>
            ) : (
                <form onSubmit={handleVerify} className="space-y-5">
                    <div>
                        <label htmlFor="code" className="text-sm font-semibold text-[var(--lr-navy)]">Verification code</label>
                        <input
                            id="code"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            value={code}
                            onChange={(e) => {
                                setCode(e.target.value.replace(/\D/g, ''))
                                setError(null)
                            }}
                            placeholder="123456"
                            className="lr-input text-center tracking-[0.4em]"
                            autoFocus
                            required
                        />
                        <p className="lr-muted mt-2 text-sm">We sent a code to {channel === 'sms' ? smsOption.maskedPhone : maskedEmail}. It expires in 5 minutes.</p>
                    </div>

                    {error && <p role="alert" className="lr-error">{error}</p>}

                    <button
                        type="submit"
                        disabled={verifying || code.length !== 6}
                        className="lr-btn lr-btn-primary w-full"
                    >
                        {verifying ? 'Verifying...' : 'Verify'}
                    </button>

                    {channel === 'sms' && <SmsCodeDisclosure maskedPhone={smsOption.maskedPhone} action="Resend code" />}

                    <button
                        type="button"
                        onClick={handleSend}
                        disabled={sending || cooldown > 0}
                        className="mx-auto block text-sm font-medium text-[var(--lr-text-2)] hover:text-[var(--lr-navy)] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:text-[var(--lr-text-2)]"
                    >
                        {sending ? 'Sending...' : cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
                    </button>

                    <button
                        type="button"
                        onClick={() => { setCodeSent(false); setCode(''); setError(null) }}
                        className="mx-auto block text-sm font-medium text-[var(--lr-text-2)] hover:text-[var(--lr-navy)]"
                    >
                        {smsOption.smsAvailable ? 'Use a different method' : 'Back'}
                    </button>
                </form>
            )}
        </LoginShell>
    )
}
