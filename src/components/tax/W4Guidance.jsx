import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import HelpTip from '@/components/tax/HelpTip'

const CHILD_CREDIT = 2200
const OTHER_CREDIT = 500

const toCount = (value) => {
    const n = parseInt(String(value ?? '').replace(/\D/g, ''), 10)
    return Number.isFinite(n) ? Math.min(n, 99) : 0
}

const Choice = ({ selected, onClick, children }) => (
    <button
        type="button"
        onClick={onClick}
        className={`px-4 py-2 rounded-lg border text-sm transition-colors ${selected
            ? 'border-[var(--primary-color)] bg-[var(--secondary-bg)] text-[var(--hover-color)]'
            : 'border-border hover:border-[var(--primary-color)]'
            }`}
    >
        {children}
    </button>
)

export function FilingStatusHelper({ onPick }) {
    const [married, setMarried] = useState(null)
    const [joint, setJoint] = useState(null)
    const [supportsHome, setSupportsHome] = useState(null)

    let suggestion = null
    if (married === true && joint === true) {
        suggestion = { value: 'joint', text: 'Married filing jointly' }
    } else if (married === true && joint === false) {
        suggestion = { value: 'single', text: 'Married filing separately (use the Single option)' }
    } else if (married === false && supportsHome === true) {
        suggestion = { value: 'head', text: 'Head of household' }
    } else if (married === false && supportsHome === false) {
        suggestion = { value: 'single', text: 'Single' }
    }

    return (
        <HelpTip label="Not sure which one to pick?">
            <div className="space-y-3">
                <div>
                    <p className="font-medium mb-1.5">Are you legally married?</p>
                    <div className="flex gap-2">
                        <Choice selected={married === true} onClick={() => setMarried(true)}>Yes</Choice>
                        <Choice selected={married === false} onClick={() => setMarried(false)}>No</Choice>
                    </div>
                </div>
                {married === true && (
                    <div>
                        <p className="font-medium mb-1.5">Will you and your spouse file one tax return together?</p>
                        <div className="flex gap-2">
                            <Choice selected={joint === true} onClick={() => setJoint(true)}>Yes</Choice>
                            <Choice selected={joint === false} onClick={() => setJoint(false)}>No, separate returns</Choice>
                        </div>
                    </div>
                )}
                {married === false && (
                    <div>
                        <p className="font-medium mb-1.5">Do you pay more than half the cost of a home for a child or other relative who lives with you?</p>
                        <div className="flex gap-2">
                            <Choice selected={supportsHome === true} onClick={() => setSupportsHome(true)}>Yes</Choice>
                            <Choice selected={supportsHome === false} onClick={() => setSupportsHome(false)}>No</Choice>
                        </div>
                    </div>
                )}
                {suggestion && (
                    <div className="flex items-center justify-between gap-3 rounded-lg bg-white/70 p-3">
                        <p>Suggested: <span className="font-medium">{suggestion.text}</span></p>
                        <Button type="button" size="sm" onClick={() => onPick(suggestion.value)} className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white">
                            Use this
                        </Button>
                    </div>
                )}
                <p>This is a general guide only. You choose the status that matches your own tax return.</p>
            </div>
        </HelpTip>
    )
}

export function OtherJobsQuestion({ data, onChange }) {
    return (
        <div className="space-y-3">
            <p className="text-sm font-medium">Do you have another job, or does your spouse work?</p>
            <div className="flex gap-2">
                <Choice selected={data.hasOtherJob === 'no'} onClick={() => onChange({ ...data, hasOtherJob: 'no', multipleJobs: false })}>No, this is the only job</Choice>
                <Choice selected={data.hasOtherJob === 'yes'} onClick={() => onChange({ ...data, hasOtherJob: 'yes' })}>Yes</Choice>
            </div>
            {data.hasOtherJob === 'yes' && (
                <div className="rounded-lg bg-[var(--secondary-bg)] p-3 space-y-3">
                    <p className="text-xs text-[var(--hover-color)]">
                        Each job withholds as if it were your only income, which can leave you short at tax time. If there are exactly two jobs in total (yours plus one more, or yours plus your spouse's), you can check the box below on both W-4s. If there are three or more, use the{' '}
                        <a href="https://www.irs.gov/individuals/tax-withholding-estimator" target="_blank" rel="noreferrer" className="underline font-medium">IRS Tax Withholding Estimator</a>.
                    </p>
                    <div className="flex items-start gap-3">
                        <button
                            type="button"
                            onClick={() => onChange({ ...data, multipleJobs: !data.multipleJobs })}
                            className={`w-5 h-5 mt-0.5 rounded border-2 flex items-center justify-center shrink-0 transition-colors ${data.multipleJobs ? 'bg-[var(--primary-color)] border-[var(--primary-color)]' : 'border-muted-foreground'}`}
                        >
                            {data.multipleJobs && (
                                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                </svg>
                            )}
                        </button>
                        <span className="text-sm">There are only two jobs total. I will do the same on the other job's W-4.</span>
                    </div>
                </div>
            )}
        </div>
    )
}

export function DependentsCalculator({ data, onChange, married }) {
    const limit = married ? '$400,000' : '$200,000'
    const eligible = data.incomeUnderLimit === true

    const update = (patch) => {
        const next = { ...data, ...patch }
        const kids = toCount(next.childCount)
        const others = toCount(next.otherDependentCount)
        const childTotal = kids * CHILD_CREDIT
        const otherTotal = others * OTHER_CREDIT
        const allowed = next.incomeUnderLimit === true
        onChange({
            ...next,
            childCredit: allowed && kids ? String(childTotal) : '',
            otherDependents: allowed && others ? String(otherTotal) : '',
            totalCredits: allowed && (kids || others) ? String(childTotal + otherTotal) : '',
        })
    }

    return (
        <div className="space-y-4">
            <div className="flex items-start gap-3">
                <button
                    type="button"
                    onClick={() => update({ incomeUnderLimit: !eligible })}
                    className={`w-5 h-5 mt-0.5 rounded border-2 flex items-center justify-center shrink-0 transition-colors ${eligible ? 'bg-[var(--primary-color)] border-[var(--primary-color)]' : 'border-muted-foreground'}`}
                >
                    {eligible && (
                        <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                    )}
                </button>
                <span className="text-sm">I expect my total income (all jobs{married ? ', both spouses' : ''}) to be {limit} or less.</span>
            </div>

            {eligible && (
                <>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                            <Label htmlFor="w4_childCount">How many children under 17?</Label>
                            <Input id="w4_childCount" inputMode="numeric" value={data.childCount || ''} placeholder="0"
                                onChange={(e) => update({ childCount: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
                            <p className="text-xs text-muted-foreground">Each counts as $2,200.</p>
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="w4_otherDependentCount">How many other dependents?</Label>
                            <Input id="w4_otherDependentCount" inputMode="numeric" value={data.otherDependentCount || ''} placeholder="0"
                                onChange={(e) => update({ otherDependentCount: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
                            <p className="text-xs text-muted-foreground">Each counts as $500.</p>
                        </div>
                    </div>
                    <div className="rounded-lg border border-border p-3 text-sm space-y-1">
                        <div className="flex justify-between"><span>Children under 17</span><span>${toCount(data.childCount) * CHILD_CREDIT}</span></div>
                        <div className="flex justify-between"><span>Other dependents</span><span>${toCount(data.otherDependentCount) * OTHER_CREDIT}</span></div>
                        <div className="flex justify-between font-medium border-t pt-1"><span>Total credits (goes on Step 3)</span><span>${toCount(data.childCount) * CHILD_CREDIT + toCount(data.otherDependentCount) * OTHER_CREDIT}</span></div>
                    </div>
                </>
            )}
            {!eligible && (
                <p className="text-xs text-muted-foreground">If your income will be higher than {limit}, leave Step 3 blank.</p>
            )}
            <HelpTip label="Who counts as a dependent?">
                <p><span className="font-medium">Child under 17:</span> a child you claim on your tax return who is younger than 17 at the end of the year.</p>
                <p><span className="font-medium">Other dependent:</span> someone else you support and claim, such as a child 17 or older or a qualifying relative.</p>
            </HelpTip>
        </div>
    )
}

const Box =({ checked, onClick, children }) => (
    <div className="flex items-start gap-3">
        <button
            type="button"
            onClick={onClick}
            className={`w-5 h-5 mt-0.5 rounded border-2 flex items-center justify-center shrink-0 transition-colors ${checked ? 'bg-[var(--primary-color)] border-[var(--primary-color)]' : 'border-muted-foreground'}`}
        >
            {checked && (
                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                </svg>
            )}
        </button>
        <span className="text-sm">{children}</span>
    </div>
)

export function ExemptionNotice({ exempt, onExemptChange, confirmA, onConfirmA, confirmB, onConfirmB, year, extra }) {
    const nextYear = year + 1

    return (
        <div className="space-y-3">
            <Box checked={exempt} onClick={() => onExemptChange(!exempt)}>
                I want to claim exemption from withholding for {year}.
            </Box>
            {exempt && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-3">
                    <div className="flex gap-2 text-amber-800">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <p className="text-xs">
                            If you claim exemption, <span className="font-medium">no tax will be taken out of your paychecks</span>. If you turn out to owe tax, you will have to pay it all when you file. An exemption also expires every year, so you would need to submit a new form by February 15, {nextYear}.
                        </p>
                    </div>
                    {extra}
                    <Box checked={confirmA} onClick={() => onConfirmA(!confirmA)}>
                        I had no tax liability last year (I owed no income tax for {year - 1}).
                    </Box>
                    <Box checked={confirmB} onClick={() => onConfirmB(!confirmB)}>
                        I expect to owe no income tax this year ({year}).
                    </Box>
                    <p className="text-xs text-amber-800">If you are not sure both are true, uncheck the exemption. Standard withholding is the safer choice.</p>
                </div>
            )}
        </div>
    )
}
