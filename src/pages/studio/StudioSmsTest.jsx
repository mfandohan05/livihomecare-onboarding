import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Send, ShieldCheck, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
    AlertDialog,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { analyzeSms, normalizePhoneE164 } from '@/lib/smsText'
import {
    SCENARIO_LABELS,
    checkTestVerification,
    getTestSmsStatus,
    loadSmsTestConfig,
    sendTestSms,
    smsTestErrorMessage,
    startTestVerification,
} from '@/lib/smsTest'

const BADGE = {
    live: 'bg-amber-50 text-amber-700',
    mock: 'bg-[#E8F0D0] text-[#577C09]',
    ok: 'bg-[#E8F0D0] text-[#577C09]',
    pending: 'bg-amber-50 text-amber-700',
    bad: 'bg-red-50 text-red-700',
}

const STATUS_BADGE = {
    delivered: BADGE.ok,
    sent: BADGE.ok,
    approved: BADGE.ok,
    queued: BADGE.pending,
    accepted: BADGE.pending,
    sending: BADGE.pending,
    pending: BADGE.pending,
    failed: BADGE.bad,
    undelivered: BADGE.bad,
    denied: BADGE.bad,
    expired: BADGE.bad,
}

const FOCUS = 'focus-visible:border-[var(--primary-color)] focus-visible:ring-[var(--primary-color)]/30'
const TERMINAL = new Set(['delivered', 'failed', 'undelivered', 'read'])

function StatusBadge({ value, className = '' }) {
    return (
        <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${STATUS_BADGE[value] || 'bg-muted text-muted-foreground'} ${className}`}>
            {value}
        </span>
    )
}

function MissingList({ title, ready, missing }) {
    return (
        <div className="rounded-lg border border-border p-4">
            <div className="flex items-center gap-2 mb-2">
                {ready
                    ? <CheckCircle2 className="w-4 h-4 text-[#577C09]" />
                    : <AlertTriangle className="w-4 h-4 text-amber-600" />}
                <p className="text-sm font-medium">{title}</p>
            </div>
            {ready ? (
                <p className="text-xs text-muted-foreground">All required secrets are set.</p>
            ) : (
                <>
                    <p className="text-xs text-muted-foreground mb-1">Live mode needs these Edge Function secrets:</p>
                    <ul className="text-xs list-disc pl-5 space-y-0.5">
                        {missing.map((name) => <li key={name} className="font-mono">{name}</li>)}
                    </ul>
                </>
            )}
        </div>
    )
}

function ResultRow({ label, children }) {
    return (
        <div className="flex items-start justify-between gap-3 py-1.5 text-sm">
            <span className="text-muted-foreground shrink-0">{label}</span>
            <span className="text-right break-all">{children}</span>
        </div>
    )
}

export default function StudioSmsTest() {
    const [config, setConfig] = useState(null)
    const [configError, setConfigError] = useState(null)
    const [phone, setPhone] = useState('')
    const [message, setMessage] = useState('RS Onboard test message. Reply STOP to opt out.')
    const [source, setSource] = useState('server')
    const [scenario, setScenario] = useState('success')
    const [confirmOpen, setConfirmOpen] = useState(false)
    const [sending, setSending] = useState(false)
    const [sendResult, setSendResult] = useState(null)
    const [refreshing, setRefreshing] = useState(false)
    const [verifyStarting, setVerifyStarting] = useState(false)
    const [verifyChecking, setVerifyChecking] = useState(false)
    const [verifyStarted, setVerifyStarted] = useState(null)
    const [code, setCode] = useState('')
    const [verifyResult, setVerifyResult] = useState(null)

    useEffect(() => {
        loadSmsTestConfig()
            .then(setConfig)
            .catch(async (err) => setConfigError(await smsTestErrorMessage(err)))
    }, [])

    const forceMock = source === 'mock'
    const effectiveMode = config ? (forceMock ? 'mock' : config.serverMode) : null
    const e164 = useMemo(() => normalizePhoneE164(phone), [phone])
    const analysis = useMemo(() => analyzeSms(message), [message])
    const maxMessage = config?.maxMessage ?? 480
    const messageReady = message.trim().length > 0 && message.trim().length <= maxMessage
    const liveBlockedSms = effectiveMode === 'live' && config && !config.messaging.ready
    const liveBlockedVerify = effectiveMode === 'live' && config && !config.verify.ready

    const resetResults = () => {
        setSendResult(null)
        setVerifyStarted(null)
        setVerifyResult(null)
        setCode('')
    }

    const refreshStatus = useCallback(async (sid, mode) => {
        setRefreshing(true)
        try {
            const data = await getTestSmsStatus({ sid, forceMock: mode === 'mock' })
            setSendResult((r) => (r && r.providerId === sid
                ? { ...r, status: data.status, errorCode: data.errorCode, error: data.error }
                : r))
            return data
        } catch (err) {
            toast.error(await smsTestErrorMessage(err))
            return null
        } finally {
            setRefreshing(false)
        }
    }, [])

    useEffect(() => {
        if (!sendResult?.ok || !sendResult.providerId || sendResult.mode !== 'live' || TERMINAL.has(sendResult.status)) return
        const id = setTimeout(() => refreshStatus(sendResult.providerId, sendResult.mode), 4000)
        return () => clearTimeout(id)
    }, [sendResult, refreshStatus])

    const doSend = async () => {
        setSending(true)
        try {
            const data = await sendTestSms({ to: phone, message, scenario, forceMock })
            setSendResult(data)
            setConfirmOpen(false)
            if (data.ok) toast.success(data.mode === 'mock' ? 'Mock message accepted. Nothing was sent.' : 'Message handed to Twilio.')
            else toast.error('The message failed. See the details below.')
        } catch (err) {
            toast.error(await smsTestErrorMessage(err))
            setConfirmOpen(false)
        } finally {
            setSending(false)
        }
    }

    const requestSend = () => {
        if (effectiveMode === 'live') setConfirmOpen(true)
        else doSend()
    }

    const startVerify = async () => {
        setVerifyStarting(true)
        setVerifyResult(null)
        try {
            const data = await startTestVerification({ to: phone, forceMock })
            setVerifyStarted(data)
            setCode('')
            if (data.ok) toast.success(data.mode === 'mock' ? `Mock code issued. Enter ${data.mockCode}.` : 'Verification code requested.')
            else toast.error(data.error || 'Could not request a code.')
        } catch (err) {
            toast.error(await smsTestErrorMessage(err))
        } finally {
            setVerifyStarting(false)
        }
    }

    const checkVerify = async (e) => {
        e.preventDefault()
        setVerifyChecking(true)
        try {
            const data = await checkTestVerification({ to: phone, code, forceMock })
            setVerifyResult(data)
            if (data.status === 'approved') toast.success('Code verified.')
            else if (data.ok) toast.error('That code is incorrect or has expired.')
            else toast.error(data.error || 'Could not check the code.')
        } catch (err) {
            toast.error(await smsTestErrorMessage(err))
        } finally {
            setVerifyChecking(false)
        }
    }

    if (configError) {
        return (
            <div className="max-w-3xl">
                <h1 className="text-2xl font-bold mb-2">SMS Testing</h1>
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                    <span>
                        SMS testing is unavailable: {configError}. It only runs when the Edge Functions have APP_ENV=development and you are signed in as a platform admin.
                    </span>
                </div>
            </div>
        )
    }

    if (!config) {
        return (
            <div className="max-w-3xl">
                <h1 className="text-2xl font-bold mb-2">SMS Testing</h1>
                <p className="text-sm text-muted-foreground">Loading...</p>
            </div>
        )
    }

    const modeBadge = effectiveMode === 'live' ? BADGE.live : BADGE.mock

    return (
        <div className="max-w-3xl">
            <AlertDialog open={confirmOpen} onOpenChange={(open) => !sending && setConfirmOpen(open)}>
                <AlertDialogContent className="max-w-md">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Send a real text message?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This sends a real SMS through Twilio to {e164 || 'the number you entered'} and may be billed to your Twilio account.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="flex flex-col sm:flex-row gap-3 pt-2">
                        <Button
                            onClick={doSend}
                            disabled={sending}
                            className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white disabled:opacity-50 w-full sm:w-auto"
                        >
                            {sending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                            {sending ? 'Sending...' : 'Send text'}
                        </Button>
                        <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={sending} className="w-full sm:w-auto">
                            Cancel
                        </Button>
                    </div>
                </AlertDialogContent>
            </AlertDialog>

            <div className="mb-8">
                <h1 className="text-2xl font-bold">SMS Testing</h1>
                <p className="text-muted-foreground">Development only. Send test texts and Twilio Verify codes to your own phone.</p>
            </div>

            <section className="bg-white rounded-xl border border-border p-6 mb-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h2 className="font-semibold">Status</h2>
                    <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${modeBadge}`}>
                        {effectiveMode === 'live' ? 'Live mode: real texts' : 'Mock mode: nothing is sent'}
                    </span>
                </div>
                <div className="divide-y divide-border mb-4">
                    <ResultRow label="Environment">{config.appEnv || 'unset'}</ResultRow>
                    <ResultRow label="Server SMS_MODE">{config.serverMode}</ResultRow>
                    <ResultRow label="Live sending enabled">{config.liveEnabled ? 'Yes' : 'No'}</ResultRow>
                    <ResultRow label="Allowlisted numbers">{config.allowlistCount}</ResultRow>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                    <MissingList title="Text messages (Programmable Messaging)" ready={config.messaging.ready} missing={config.messaging.missing} />
                    <MissingList title="Verification codes (Twilio Verify)" ready={config.verify.ready} missing={config.verify.missing} />
                </div>
            </section>

            <section className="bg-white rounded-xl border border-border p-6 mb-6">
                <h2 className="font-semibold mb-4">Scenario</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                        <Label>Mode</Label>
                        <Select value={source} onValueChange={(v) => { setSource(v); resetResults() }}>
                            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value="server">Use server setting ({config.serverMode})</SelectItem>
                                {config.serverMode === 'live' && <SelectItem value="mock">Force mock (nothing is sent)</SelectItem>}
                            </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">Live mode is controlled by the server secrets and cannot be switched on from this page.</p>
                    </div>
                    <div className="space-y-1.5">
                        <Label>Mock outcome</Label>
                        <Select value={scenario} onValueChange={setScenario} disabled={effectiveMode !== 'mock'}>
                            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                {config.scenarios.map((s) => <SelectItem key={s} value={s}>{SCENARIO_LABELS[s] || s}</SelectItem>)}
                            </SelectContent>
                        </Select>
                        <p className="text-xs text-muted-foreground">Applies to mock text messages only.</p>
                    </div>
                </div>
                <div className="space-y-1.5 mt-4">
                    <Label htmlFor="sms-test-phone">Phone number</Label>
                    <Input
                        id="sms-test-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="off"
                        value={phone}
                        onChange={(e) => { setPhone(e.target.value); resetResults() }}
                        placeholder="(919) 555-0123"
                        className={FOCUS}
                    />
                    <p className="text-xs text-muted-foreground">
                        US numbers only.{e164 ? ` Will be sent as ${e164}.` : ''}
                        {effectiveMode === 'live' && ' In live mode the number must be in SMS_ALLOWLIST.'}
                    </p>
                </div>
            </section>

            <section className="bg-white rounded-xl border border-border p-6 mb-6">
                <h2 className="font-semibold mb-4">Send a text message</h2>
                <div className="space-y-1.5">
                    <Label htmlFor="sms-test-message">Message</Label>
                    <Textarea
                        id="sms-test-message"
                        value={message}
                        maxLength={maxMessage}
                        onChange={(e) => setMessage(e.target.value)}
                        rows={4}
                        className={FOCUS}
                    />
                    <p className="text-xs text-muted-foreground text-right">
                        {analysis.length} characters · {analysis.segments} {analysis.segments === 1 ? 'segment' : 'segments'} · {analysis.encoding}
                    </p>
                </div>
                {liveBlockedSms && (
                    <p className="mt-3 text-sm text-amber-700">Live text messages are not ready. See the missing secrets above.</p>
                )}
                <div className="mt-4">
                    <Button
                        onClick={requestSend}
                        disabled={!e164 || !messageReady || sending || liveBlockedSms}
                        className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white disabled:opacity-50"
                    >
                        {sending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                        {sending ? 'Sending...' : 'Send test text'}
                    </Button>
                </div>
                {sendResult && (
                    <div className="mt-5 rounded-lg border border-border bg-muted/30 p-4">
                        <div className="flex items-center justify-between gap-2 mb-1">
                            <p className="text-sm font-medium flex items-center gap-2">
                                {sendResult.ok ? <CheckCircle2 className="w-4 h-4 text-[#577C09]" /> : <XCircle className="w-4 h-4 text-red-600" />}
                                {sendResult.ok ? 'Accepted' : 'Failed'}
                            </p>
                            <StatusBadge value={sendResult.status} />
                        </div>
                        <div className="divide-y divide-border">
                            <ResultRow label="Mode">{sendResult.mode}</ResultRow>
                            <ResultRow label="Message SID">{sendResult.providerId || '—'}</ResultRow>
                            <ResultRow label="Encoding">{sendResult.encoding} · {sendResult.segments} {sendResult.segments === 1 ? 'segment' : 'segments'}</ResultRow>
                            {sendResult.error && <ResultRow label="Error">{sendResult.errorCode ? `${sendResult.errorCode}: ` : ''}{sendResult.error}</ResultRow>}
                        </div>
                        {sendResult.ok && sendResult.providerId && sendResult.mode === 'live' && (
                            <Button
                                variant="outline"
                                size="sm"
                                className="mt-3"
                                disabled={refreshing}
                                onClick={() => refreshStatus(sendResult.providerId, sendResult.mode)}
                            >
                                <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? 'animate-spin' : ''}`} />
                                Refresh delivery status
                            </Button>
                        )}
                    </div>
                )}
            </section>

            <section className="bg-white rounded-xl border border-border p-6 mb-6">
                <div className="flex items-center gap-2 mb-4">
                    <ShieldCheck className="w-5 h-5 text-[var(--primary-color)]" />
                    <h2 className="font-semibold">Verification code</h2>
                </div>
                <p className="text-sm text-muted-foreground mb-4">
                    Requests a six-digit code through Twilio Verify. This does not need a Twilio phone number.
                    {effectiveMode === 'mock' && ` In mock mode the only valid code is ${config.mockVerifyCode}.`}
                </p>
                {liveBlockedVerify && (
                    <p className="mb-3 text-sm text-amber-700">Live verification is not ready. See the missing secrets above.</p>
                )}
                <Button
                    onClick={startVerify}
                    disabled={!e164 || verifyStarting || liveBlockedVerify}
                    variant="outline"
                >
                    {verifyStarting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
                    {verifyStarting ? 'Requesting...' : verifyStarted?.ok ? 'Send a new code' : 'Send verification code'}
                </Button>

                {verifyStarted && !verifyStarted.ok && (
                    <p role="alert" className="mt-3 text-sm text-red-600">
                        {verifyStarted.errorCode ? `${verifyStarted.errorCode}: ` : ''}{verifyStarted.error}
                    </p>
                )}

                {verifyStarted?.ok && (
                    <form onSubmit={checkVerify} className="mt-5 space-y-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="sms-test-code">Code</Label>
                            <Input
                                id="sms-test-code"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                maxLength={6}
                                value={code}
                                onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setVerifyResult(null) }}
                                placeholder="123456"
                                className={`max-w-48 tracking-[0.3em] ${FOCUS}`}
                            />
                        </div>
                        <Button
                            type="submit"
                            disabled={code.length !== 6 || verifyChecking}
                            className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white disabled:opacity-50"
                        >
                            {verifyChecking && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            {verifyChecking ? 'Checking...' : 'Verify code'}
                        </Button>
                    </form>
                )}

                {verifyResult && (
                    <div className="mt-5 rounded-lg border border-border bg-muted/30 p-4">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-medium flex items-center gap-2">
                                {verifyResult.status === 'approved'
                                    ? <CheckCircle2 className="w-4 h-4 text-[#577C09]" />
                                    : <XCircle className="w-4 h-4 text-red-600" />}
                                {verifyResult.status === 'approved' ? 'Code verified' : 'Not verified'}
                            </p>
                            <StatusBadge value={verifyResult.status} />
                        </div>
                        {verifyResult.error && (
                            <p className="mt-2 text-sm text-red-600">{verifyResult.errorCode ? `${verifyResult.errorCode}: ` : ''}{verifyResult.error}</p>
                        )}
                        <p className="mt-2 text-xs text-muted-foreground">This test does not sign anyone in or change any account.</p>
                    </div>
                )}
            </section>
        </div>
    )
}
