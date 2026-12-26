import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { FileText, ChevronLeft, ChevronRight, CheckCircle, AlertCircle, AlertTriangle, Loader2 } from 'lucide-react'
import { saveTaxFormData } from '@/lib/caregiver'
import { supabase } from '@/lib/supabase'
import { formatPhone, formatDOB, splitName } from '@/lib/formUtils'
import StateSelect from '@/components/global/StateSelect'
import AddressAutocompleteField from '@/components/global/AddressAutocompleteField'
import HelpTip from '@/components/tax/HelpTip'
import PlainLanguageIntro from '@/components/tax/PlainLanguageIntro'
import ReviewPanel from '@/components/tax/ReviewPanel'
import { FilingStatusHelper, OtherJobsQuestion, DependentsCalculator, ExemptionNotice } from '@/components/tax/W4Guidance'

const today = new Date().toLocaleDateString('en-US', {
    month: '2-digit', day: '2-digit', year: 'numeric'
}).replace(/\//g, '/')

const STEP_DEFINITIONS = {
    i9: { title: 'Form I-9', subtitle: 'Employment Eligibility Verification — Section 1' },
    w4: { title: 'Form W-4', subtitle: 'Federal Employee Withholding Certificate' },
    w9: { title: 'Form W-9', subtitle: 'Request for Taxpayer Identification Number' },
    nc4ez: { title: 'NC-4EZ', subtitle: 'North Carolina Employee Withholding Certificate' },
}

const formatCityStateZip = (city, state, zip) =>
    `${city || ''}${city ? ', ' : ''}${state || ''} ${zip || ''}`.trim()

const buildI9Autofill = (caregiver, personalInfo) => {
    const { firstName, lastName } = splitName(caregiver?.name)
    return {
        firstName,
        lastName,
        address: personalInfo?.streetAddress || '',
        city: personalInfo?.city || '',
        state: personalInfo?.state || '',
        zip: personalInfo?.zip || '',
        email: caregiver?.email || '',
        phone: caregiver?.phone || '',
    }
}

const buildW4Autofill = (caregiver, personalInfo) => {
    const { firstName, lastName } = splitName(caregiver?.name)
    return {
        firstName,
        lastName,
        address: personalInfo?.streetAddress || '',
        address2: '',
        cityStateZip: formatCityStateZip(personalInfo?.city, personalInfo?.state, personalInfo?.zip),
    }
}

const buildW9Autofill = (caregiver, personalInfo) => ({
    name: caregiver?.name || '',
    address: personalInfo?.streetAddress || '',
    address2: '',
    cityStateZip: formatCityStateZip(personalInfo?.city, personalInfo?.state, personalInfo?.zip),
})

const buildNC4EZAutofill = (caregiver, personalInfo) => {
    const { firstName, lastName } = splitName(caregiver?.name)
    return {
        firstName,
        lastName,
        address: personalInfo?.streetAddress || '',
        address2: '',
        city: personalInfo?.city || '',
        state: personalInfo?.state || '',
        zip: personalInfo?.zip || '',
    }
}

const Field = ({ label, id, children, required, help, hint }) => (
    <div className="space-y-1.5">
        <Label htmlFor={id}>
            {label}
            {required && <span className="text-red-500 ml-1">*</span>}
        </Label>
        {children}
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        {help}
    </div>
)

const maskSsn = (v) => (v ? `•••-••-${String(v).replace(/\D/g, '').slice(-4)}` : '')
const money = (v) => (v ? `$${v}` : '$0')
const FILING_LABELS = {
    single: 'Single or Married filing separately',
    joint: 'Married filing jointly or Qualifying surviving spouse',
    head: 'Head of household',
}
const isValidDate = (v) => {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v || '')
    if (!m) return false
    const d = new Date(Number(m[3]), Number(m[1]) - 1, Number(m[2]))
    return d.getMonth() === Number(m[1]) - 1 && d.getDate() === Number(m[2]) && Number(m[3]) > 1900
}
const isValidSsn = (v) => (v || '').replace(/\D/g, '').length === 9
const cleanMoney = (e) => e.target.value.replace(/[^0-9.]/g, '').slice(0, 9)
const taxYear = new Date().getFullYear()

const RadioOption = ({ value, label, checked, onChange }) => (
    <button
        type="button"
        onClick={() => onChange(value)}
        className={`w-full text-left px-4 py-3 rounded-lg border text-sm transition-colors flex items-center gap-3 ${checked
            ? 'border-[var(--primary-color)] bg-[var(--secondary-bg)] text-[var(--hover-color)]'
            : 'border-border hover:border-[var(--primary-color)] hover:bg-[var(--secondary-bg)]/30'
            }`}
    >
        <div className={`w-4 h-4 rounded-full border-2 shrink-0 flex items-center justify-center ${checked ? 'border-[var(--primary-color)]' : 'border-muted-foreground'
            }`}>
            {checked && <div className="w-2 h-2 rounded-full bg-[var(--primary-color)]" />}
        </div>
        {label}
    </button>
)

const Checkbox = ({ checked, onChange, label }) => (
    <div className="flex items-center gap-3">
        <button
            type="button"
            onClick={() => onChange(!checked)}
            className={`w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-colors ${checked ? 'bg-[var(--primary-color)] border-[var(--primary-color)]' : 'border-muted-foreground'
                }`}
        >
            {checked && (
                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                </svg>
            )}
        </button>
        {label && <label className="text-sm">{label}</label>}
    </div>
)

function I9Form({ data, onChange, onSave, saved, companyName }) {
    const set = (key) => (e) => onChange({ ...data, [key]: e.target.value })

    const citizenshipOptions = [
        { value: '1', label: 'A citizen of the United States', description: 'You were born in the U.S. or became a citizen through naturalization.' },
        { value: '2', label: 'A noncitizen national of the United States', description: 'Rare. This mostly applies to people born in American Samoa or Swains Island.' },
        { value: '3', label: 'A lawful permanent resident (enter USCIS or A-Number below)', description: 'You have a green card.' },
        { value: '4', label: 'An alien authorized to work (enter expiration date and number below)', description: 'You are allowed to work for a limited time, for example with a work permit (EAD) or a work visa.' },
    ]

    const aNumberOk = (v) => !v || /^A?-?\d{7,9}$/i.test(v.trim())
    const i94Ok = (v) => !v || /^[A-Za-z0-9]{11}$/.test(v)
    const formatsOk = (!data.dob || isValidDate(data.dob)) &&
        (!data.ssn || isValidSsn(data.ssn)) &&
        (!data.expDate || isValidDate(data.expDate)) &&
        aNumberOk(data.uscisNumber) && aNumberOk(data.uscisANumberAlien) && i94Ok(data.i94AdmissionNumber)

    const alienFieldComplete = data.citizenshipStatus !== '4' || (
        data.alienNumberType && (
            (data.alienNumberType === 'uscis' && data.uscisANumberAlien) ||
            (data.alienNumberType === 'i94' && data.i94AdmissionNumber) ||
            (data.alienNumberType === 'passport' && data.foreignPassportNumber && data.countryOfIssuance)
        )
    )
    const canSave = data.lastName && data.firstName && data.address &&
        data.city && data.state && data.zip && data.dob &&
        data.email && data.phone && data.citizenshipStatus && formatsOk &&
        (data.citizenshipStatus === '3' || data.citizenshipStatus === '4' || data.ssn) &&
        alienFieldComplete && (data.citizenshipStatus !== '4' || isValidDate(data.expDate))
    return (
        <div className="space-y-6">
            <PlainLanguageIntro title="What is the I-9?">
                <p>
                    The I-9 confirms you are allowed to work in the United States. Federal law requires every employer to complete one for every new employee. It does not affect how much tax is taken from your pay.
                </p>
            </PlainLanguageIntro>

            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex gap-3">
                <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-sm text-amber-800">
                    <p className="font-medium mb-1">You are completing Section 1 only.</p>
                    <p>{companyName} will complete Section 2 with you directly.</p>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Personal Information</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="Last name" id="i9_lastName" required>
                        <Input id="i9_lastName" value={data.lastName || ''} onChange={set('lastName')} placeholder="Santos" />
                    </Field>
                    <Field label="First name" id="i9_firstName" required>
                        <Input id="i9_firstName" value={data.firstName || ''} onChange={set('firstName')} placeholder="Maria" />
                    </Field>
                    <Field label="Middle initial" id="i9_middleInitial">
                        <Input id="i9_middleInitial" value={data.middleInitial || ''} onChange={set('middleInitial')} placeholder="A" maxLength={1} />
                    </Field>
                    <Field label="Other last names used" id="i9_otherLastNames">
                        <Input id="i9_otherLastNames" value={data.otherLastNames || ''} onChange={set('otherLastNames')} placeholder="N/A" />
                    </Field>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Address</h3>
                <div className="space-y-4">
                    {/* <Field label="Address Line 1" id="i9_address" required>
                        <Input id="i9_address" value={data.address || ''} onChange={set('address')} placeholder="123 Main St" />
                    </Field> */}
                    <AddressAutocompleteField
                        label="Address Line 1"
                        value={data.address || ''}
                        onSelect={(parsed) => {
                            onChange({
                                ...data,
                                address: parsed.streetAddress || data.address,
                                city: parsed.city || data.city,
                                state: parsed.state || data.state,
                                zip: parsed.zip || data.zip,
                            })
                        }}
                    />
                    <Field label="Address Line 2" id="i9_apt">
                        <Input id="i9_apt" value={data.apt || ''} onChange={set('apt')} placeholder="Apt 4B (if applicable)" />
                    </Field>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <Field label="City" id="i9_city" required>
                            <Input id="i9_city" value={data.city || ''} onChange={set('city')} placeholder="Charlotte" />
                        </Field>
                        <Field label="State" id="i9_state" required>
                            <StateSelect id="i9_state" value={data.state || ''}
                                onChange={(e) => onChange({ ...data, state: e.target.value })} required />
                        </Field>
                        <Field label="ZIP code" id="i9_zip" required>
                            <Input id="i9_zip" value={data.zip || ''} inputMode="numeric" placeholder="28201" maxLength={5}
                                onChange={(e) => onChange({ ...data, zip: e.target.value.replace(/\D/g, '').slice(0, 5) })} />
                        </Field>
                    </div>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Additional Information</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="Date of birth (MM/DD/YYYY)" id="i9_dob" required
                        hint={data.dob && !isValidDate(data.dob) ? 'Enter a full date like 01/15/1990.' : undefined}>
                        <Input id="i9_dob" value={data.dob || ''} inputMode="numeric"
                            onChange={(e) => onChange({ ...data, dob: formatDOB(e.target.value) })}
                            placeholder="01/15/1990" />
                    </Field>
                    <Field label="U.S. Social Security Number" id="i9_ssn" required={data.citizenshipStatus === '1' || data.citizenshipStatus === '2'}
                        hint={data.ssn && !isValidSsn(data.ssn)
                            ? 'Enter all 9 digits.'
                            : data.citizenshipStatus === '3' || data.citizenshipStatus === '4'
                                ? 'Optional for your selection. Add it if you have one.'
                                : undefined}>
                        <Input id="i9_ssn" value={data.ssn || ''} onChange={(e) => {
                            const digits = e.target.value.replace(/\D/g, '').slice(0, 9)
                            let formatted = digits;
                            if (digits.length > 5) {
                                formatted = `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`
                            } else if (digits.length > 3) {
                                formatted = `${digits.slice(0, 3)}-${digits.slice(3)}`
                            }
                            onChange({ ...data, ssn: formatted })
                        }} placeholder="XXX-XX-XXXX" />
                    </Field>
                    <Field label="Email address" id="i9_email" required>
                        <Input id="i9_email" type="email" value={data.email || ''} onChange={set('email')} placeholder="maria@email.com" />
                    </Field>
                    <Field label="Telephone number" id="i9_phone" required>
                        <Input id="i9_phone" type="tel" inputMode="tel" value={data.phone || ''}
                            onChange={(e) => onChange({ ...data, phone: formatPhone(e.target.value) })}
                            placeholder="(704) 555-0123" />
                    </Field>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Citizenship / Immigration Status <span className="text-red-500">*</span></h3>
                <div className="space-y-2">
                    {citizenshipOptions.map((opt) => (
                        <RadioOption key={opt.value} value={opt.value} checked={data.citizenshipStatus === opt.value} onChange={(v) => onChange({ ...data, citizenshipStatus: v })}
                            label={<span><span className="block">{opt.label}</span><span className="block text-xs text-muted-foreground mt-0.5">{opt.description}</span></span>} />
                    ))}
                </div>
                {data.citizenshipStatus === '3' && (
                    <div className="mt-4">
                        <Field label="USCIS A-Number" id="i9_uscis"
                            hint={!aNumberOk(data.uscisNumber) ? 'An A-Number is the letter A followed by 7 to 9 digits.' : 'Found on your green card.'}>
                            <Input id="i9_uscis" value={data.uscisNumber || ''} onChange={set('uscisNumber')} placeholder="A-000000000" />
                        </Field>
                    </div>
                )}
                {data.citizenshipStatus === '4' && (
                    <div className="mt-4 space-y-4">
                        <Field label="Expiration date (MM/DD/YYYY)" id="i9_expDate" required
                            hint={data.expDate && !isValidDate(data.expDate) ? 'Enter a full date like 01/01/2027.' : 'Found on your work permit or visa paperwork.'}>
                            <Input id="i9_expDate" value={data.expDate || ''} inputMode="numeric"
                                onChange={(e) => onChange({ ...data, expDate: formatDOB(e.target.value) })}
                                placeholder="01/01/2027" />
                        </Field>

                        <div>
                            <Label>Select one of the following <span className="text-red-500">*</span></Label>
                            <div className="space-y-2 mt-2">
                                <RadioOption
                                    value="uscis"
                                    label="USCIS A-Number"
                                    checked={data.alienNumberType === 'uscis'}
                                    onChange={(v) => onChange({ ...data, alienNumberType: v })}
                                />
                                <RadioOption
                                    value="i94"
                                    label="Form I-94 Admission Number"
                                    checked={data.alienNumberType === 'i94'}
                                    onChange={(v) => onChange({ ...data, alienNumberType: v })}
                                />
                                <RadioOption
                                    value="passport"
                                    label="Foreign Passport Number and Country of Issuance"
                                    checked={data.alienNumberType === 'passport'}
                                    onChange={(v) => onChange({ ...data, alienNumberType: v })}
                                />
                            </div>
                        </div>

                        {data.alienNumberType === 'uscis' && (
                            <Field label="USCIS A-Number" id="i9_uscisAlien" required
                                hint={!aNumberOk(data.uscisANumberAlien) ? 'An A-Number is the letter A followed by 7 to 9 digits.' : undefined}>
                                <Input id="i9_uscisAlien" value={data.uscisANumberAlien || ''} onChange={set('uscisANumberAlien')} placeholder="A123456789" />
                            </Field>
                        )}

                        {data.alienNumberType === 'i94' && (
                            <Field label="Form I-94 Admission Number" id="i9_i94" required
                                hint={!i94Ok(data.i94AdmissionNumber) ? 'An I-94 number is 11 letters and numbers.' : undefined}>
                                <Input id="i9_i94" value={data.i94AdmissionNumber || ''} onChange={set('i94AdmissionNumber')} placeholder="12345678901" maxLength={11} />
                            </Field>
                        )}

                        {data.alienNumberType === 'passport' && (
                            <div className="space-y-4">
                                <Field label="Foreign Passport Number" id="i9_passport" required>
                                    <Input id="i9_passport" value={data.foreignPassportNumber || ''} onChange={set('foreignPassportNumber')} placeholder="Passport number" />
                                </Field>
                                <Field label="Country of Issuance" id="i9_country" required>
                                    <Input id="i9_country" value={data.countryOfIssuance || ''} onChange={set('countryOfIssuance')} placeholder="e.g. Mexico" />
                                </Field>
                            </div>
                        )}
                    </div>
                )}
            </div>

            <div className="border-t pt-6">
                <p className="text-xs text-muted-foreground mb-4">
                    I attest, under penalty of perjury, that I am aware that federal law provides for imprisonment and/or fines for false statements or use of false documents. The information I have provided is true and correct.
                </p>
                <p className="text-xs text-muted-foreground mb-4">Date: {today}</p>
                {saved ? (
                    <div className="flex items-center gap-2 text-[var(--primary-color)] text-sm font-medium">
                        <CheckCircle className="w-4 h-4" />
                        Section 1 saved successfully
                    </div>
                ) : (
                    <Button onClick={onSave} disabled={!canSave} className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white px-8 disabled:opacity-50 disabled:cursor-not-allowed">
                        Review Section 1
                    </Button>
                )}
            </div>
        </div>
    )
}

const W4_RESET = {
    hasOtherJob: undefined,
    multipleJobs: false,
    incomeUnderLimit: false,
    childCount: '',
    otherDependentCount: '',
    childCredit: '',
    otherDependents: '',
    totalCredits: '',
    otherIncome: '',
    deductions: '',
    extraWithholding: '',
    exempt: false,
    exemptConfirmA: false,
    exemptConfirmB: false,
}

function W4Form({ data, onChange, onSave, saved, companyName }) {
    const set = (key) => (e) => onChange({ ...data, [key]: e.target.value })
    const adjust = data.adjust === true

    const filingOptions = [
        { value: 'single', label: 'Single or Married filing separately' },
        { value: 'joint', label: 'Married filing jointly or Qualifying surviving spouse' },
        { value: 'head', label: 'Head of household' },
    ]

    const exemptOk = !data.exempt || (data.exemptConfirmA && data.exemptConfirmB)
    const canSave = data.firstName && data.lastName && isValidSsn(data.ssn) &&
        data.address && data.cityStateZip && data.filingStatus && exemptOk &&
        (!data.startDate || isValidDate(data.startDate))

    return (
        <div className="space-y-6">
            <PlainLanguageIntro title="What is the W-4?">
                <p>
                    The W-4 tells {companyName || 'your employer'} how much federal income tax to take out of each paycheck. Taking out too little can mean a bill at tax time. Taking out too much means a bigger refund later, but less money in each check.
                </p>
                <p>
                    <span className="font-medium">Most people only need Step 1.</span> If you are unsure, choose standard withholding below and sign.
                </p>
            </PlainLanguageIntro>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Step 1 — Personal Information <span className="text-red-500">*</span></h3>
                <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <Field label="First name and middle initial" id="w4_firstName" required>
                            <Input id="w4_firstName" value={data.firstName || ''} onChange={set('firstName')} placeholder="Maria A." />
                        </Field>
                        <Field label="Last name" id="w4_lastName" required>
                            <Input id="w4_lastName" value={data.lastName || ''} onChange={set('lastName')} placeholder="Santos" />
                        </Field>
                    </div>
                    <AddressAutocompleteField
                        label="Address Line 1"
                        value={data.address || ''}
                        onSelect={(parsed) => {
                            onChange({
                                ...data,
                                address: parsed.streetAddress || data.address,
                                cityStateZip: `${parsed.city || ''}${parsed.city ? ', ' : ''}${parsed.state || ''} ${parsed.zip || ''}`.trim()
                            })
                        }}
                        required
                    />
                    <Field label="Address Line 2" id="w4_address2">
                        <Input id="w4_address2" value={data.address2 || ''} onChange={set('address2')} placeholder="Apt 4B (if applicable)" />
                    </Field>
                    <Field label="City, state, and ZIP code" id="w4_cityStateZip" required>
                        <Input id="w4_cityStateZip" value={data.cityStateZip || ''} onChange={set('cityStateZip')} placeholder="Charlotte, NC 28201" />
                    </Field>
                    <Field label="Social Security Number" id="w4_ssn" required
                        hint={data.ssn && !isValidSsn(data.ssn) ? 'Enter all 9 digits.' : undefined}>
                        <Input id="w4_ssn" value={data.ssn || ''} placeholder="XXX-XX-XXXX" inputMode="numeric"
                            onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, '').slice(0, 9)
                                let formatted = digits
                                if (digits.length > 5) formatted = `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`
                                else if (digits.length > 3) formatted = `${digits.slice(0, 3)}-${digits.slice(3)}`
                                onChange({ ...data, ssn: formatted })
                            }} />
                    </Field>
                    <Field label="First date of employment (MM/DD/YYYY)" id="w4_startDate"
                        hint={data.startDate && !isValidDate(data.startDate) ? 'Enter a full date like 01/15/2027.' : 'Optional. Your employer can fill this in if you are not sure.'}>
                        <Input id="w4_startDate" value={data.startDate || ''} inputMode="numeric" placeholder="01/15/2027"
                            onChange={(e) => onChange({ ...data, startDate: formatDOB(e.target.value) })} />
                    </Field>
                    <div>
                        <Label>Filing status <span className="text-red-500">*</span></Label>
                        <div className="space-y-2 mt-2">
                            {filingOptions.map((opt) => (
                                <RadioOption key={opt.value} value={opt.value} label={opt.label} checked={data.filingStatus === opt.value} onChange={(v) => onChange({ ...data, filingStatus: v })} />
                            ))}
                        </div>
                        <div className="mt-3">
                            <FilingStatusHelper onPick={(v) => onChange({ ...data, filingStatus: v })} />
                        </div>
                    </div>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Steps 2–4 — Withholding Adjustments <span className="text-xs font-normal text-muted-foreground">(optional)</span></h3>
                <div className="space-y-2">
                    <RadioOption
                        value="standard"
                        checked={!adjust}
                        onChange={() => onChange({ ...data, ...W4_RESET, adjust: false })}
                        label="Use standard withholding (recommended). I will skip Steps 2–4."
                    />
                    <RadioOption
                        value="adjust"
                        checked={adjust}
                        onChange={() => onChange({ ...data, adjust: true })}
                        label="I need to adjust my withholding (second job, dependents, or other changes)."
                    />
                </div>
            </div>

            {adjust && (
                <>
                    <div>
                        <h3 className="text-sm font-medium mb-4 pb-2 border-b">Step 2 — Multiple Jobs or Spouse Works</h3>
                        <OtherJobsQuestion data={data} onChange={onChange} />
                    </div>

                    <div>
                        <h3 className="text-sm font-medium mb-4 pb-2 border-b">Step 3 — Claim Dependents</h3>
                        <DependentsCalculator data={data} onChange={onChange} married={data.filingStatus === 'joint'} />
                    </div>

                    <div>
                        <h3 className="text-sm font-medium mb-4 pb-2 border-b">Step 4 — Other Adjustments</h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <Field label="4(a) Other income (not from jobs)" id="w4_otherIncome"
                                help={<HelpTip>
                                    <p>Income that has no tax taken out, such as interest, dividends or retirement income. Enter the yearly amount to have more withheld from this job.</p>
                                    <p>Do not include income from jobs. Leave at $0 if you have none.</p>
                                </HelpTip>}>
                                <Input id="w4_otherIncome" inputMode="decimal" value={data.otherIncome || ''} onChange={(e) => onChange({ ...data, otherIncome: cleanMoney(e) })} placeholder="$0" />
                            </Field>
                            <Field label="4(b) Deductions" id="w4_deductions"
                                help={<HelpTip>
                                    <p>Only if you expect to itemize deductions and they will be more than the standard deduction. Most people leave this at $0.</p>
                                    <p>Enter the yearly amount above the standard deduction. This lowers how much is withheld.</p>
                                </HelpTip>}>
                                <Input id="w4_deductions" inputMode="decimal" value={data.deductions || ''} onChange={(e) => onChange({ ...data, deductions: cleanMoney(e) })} placeholder="$0" />
                            </Field>
                            <Field label="4(c) Extra withholding per pay period" id="w4_extraWithholding"
                                help={<HelpTip>
                                    <p>An extra dollar amount taken out of every paycheck. Use it if you want a bigger refund or expect to owe tax at filing time.</p>
                                    <p>For example, entering $20 on a biweekly schedule adds about $520 of tax paid over the year.</p>
                                </HelpTip>}>
                                <Input id="w4_extraWithholding" inputMode="decimal" value={data.extraWithholding || ''} onChange={(e) => onChange({ ...data, extraWithholding: cleanMoney(e) })} placeholder="$0" />
                            </Field>
                        </div>
                        <div className="mt-6">
                            <ExemptionNotice
                                year={taxYear}
                                exempt={data.exempt || false}
                                onExemptChange={(v) => onChange({ ...data, exempt: v, exemptConfirmA: false, exemptConfirmB: false })}
                                confirmA={data.exemptConfirmA || false}
                                onConfirmA={(v) => onChange({ ...data, exemptConfirmA: v })}
                                confirmB={data.exemptConfirmB || false}
                                onConfirmB={(v) => onChange({ ...data, exemptConfirmB: v })}
                            />
                        </div>
                    </div>
                </>
            )}

            <div className="border-t pt-6">
                <p className="text-xs text-muted-foreground mb-4">Under penalties of perjury, I declare that this certificate, to the best of my knowledge and belief, is true, correct, and complete.</p>
                <p className="text-xs text-muted-foreground mb-4">Date: {today}</p>
                {saved ? (
                    <div className="flex items-center gap-2 text-[var(--primary-color)] text-sm font-medium">
                        <CheckCircle className="w-4 h-4" />
                        W-4 saved successfully
                    </div>
                ) : (
                    <Button onClick={onSave} disabled={!canSave} className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white px-8 disabled:opacity-50 disabled:cursor-not-allowed">
                        Review W-4
                    </Button>
                )}
            </div>
        </div>
    )
}

function W9Form({ data, onChange, onSave, saved, companyName }) {
    const set = (key) => (e) => onChange({ ...data, [key]: e.target.value })

    const taxClassifications = [
        { value: 'individual', label: 'Individual / Sole proprietor' },
        { value: 'c_corp', label: 'C Corporation' },
        { value: 's_corp', label: 'S Corporation' },
        { value: 'partnership', label: 'Partnership' },
        { value: 'trust', label: 'Trust / Estate' },
        { value: 'llc', label: 'LLC' },
        { value: 'other', label: 'Other' },
    ]

    const canSave = data.name && data.address && data.cityStateZip &&
        (data.ssn || data.ein) && data.taxClassification && !(data.ssn && data.ein)

    return (
        <div className="space-y-6">
            <div className="bg-[var(--secondary-bg)] rounded-lg p-4">
                <p className="text-sm text-[var(--hover-color)]">
                    <span className="font-medium">W-9 is for independent contractors.</span> As a contractor with {companyName}, you are responsible for paying your own taxes. This form provides your taxpayer identification number for 1099 reporting.
                </p>
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Name & Business Information</h3>
                <div className="space-y-4">
                    <Field label="Full legal name (as shown on your tax return)" id="w9_name" required>
                        <Input id="w9_name" value={data.name || ''} onChange={set('name')} placeholder="Dr. James Carter" />
                    </Field>
                    <Field label="Business name / DBA (if different from above)" id="w9_businessName">
                        <Input id="w9_businessName" value={data.businessName || ''} onChange={set('businessName')} placeholder="Leave blank if not applicable" />
                    </Field>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Federal Tax Classification <span className="text-red-500">*</span></h3>
                <div className="mb-3">
                    <HelpTip label="Which one should I choose?">
                        <p>If you work for yourself under your own name, with no company set up, choose <span className="font-medium">Individual / Sole proprietor</span>.</p>
                        <p>Choose a corporation, partnership or LLC option only if you have formally set up that kind of business and are being paid through it.</p>
                    </HelpTip>
                </div>
                <div className="space-y-2">
                    {taxClassifications.map((opt) => (
                        <RadioOption key={opt.value} value={opt.value} label={opt.label} checked={data.taxClassification === opt.value} onChange={(v) => onChange({ ...data, taxClassification: v })} />
                    ))}
                </div>
                {data.taxClassification === 'llc' && (
                    <div className="mt-4">
                        <Field label="LLC tax classification (C = C corp, S = S corp, P = Partnership)" id="w9_llcClass">
                            <Input id="w9_llcClass" value={data.llcClassification || ''} onChange={set('llcClassification')} placeholder="C, S, or P" maxLength={1} />
                        </Field>
                    </div>
                )}
                {data.taxClassification === 'other' && (
                    <div className="mt-4">
                        <Field label="Other description" id="w9_otherDesc">
                            <Input id="w9_otherDesc" value={data.otherDescription || ''} onChange={set('otherDescription')} placeholder="Describe entity type" />
                        </Field>
                    </div>
                )}
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Address</h3>
                <div className="space-y-4">
                    <AddressAutocompleteField
                        label="Street address"
                        value={data.address || ''}
                        onSelect={(parsed) => {
                            onChange({
                                ...data,
                                address: parsed.streetAddress || data.address,
                                cityStateZip: `${parsed.city || ''}${parsed.city ? ', ' : ''}${parsed.state || ''} ${parsed.zip || ''}`.trim()
                            })
                        }}
                    />
                    <Field label="Address Line 2 (Apt, suite, etc.)" id="w9_address2">
                        <Input id="w9_address2" value={data.address2 || ''} onChange={set('address2')} placeholder="Apt 4B (if applicable)" />
                    </Field>
                    <Field label="City, state, and ZIP code" id="w9_cityStateZip" required>
                        <Input id="w9_cityStateZip" value={data.cityStateZip || ''} onChange={set('cityStateZip')} placeholder="Charlotte, NC 28201" />
                    </Field>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Taxpayer Identification Number <span className="text-red-500">*</span></h3>
                <p className="text-xs text-muted-foreground mb-2">For individuals enter your SSN. For entities enter your EIN. Enter only one.</p>
                <div className="mb-4">
                    <HelpTip label="SSN or EIN?">
                        <p>Most individual contractors use their SSN. Use an EIN only if the IRS issued one to your business and you are being paid through that business.</p>
                    </HelpTip>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="Social Security Number (SSN)" id="w9_ssn">
                        <Input id="w9_ssn" value={data.ssn || ''} placeholder="XXX-XX-XXXX" inputMode="numeric"
                            disabled={!!data.ein}
                            onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, '').slice(0, 9)
                                let formatted = digits
                                if (digits.length > 5) formatted = `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`
                                else if (digits.length > 3) formatted = `${digits.slice(0, 3)}-${digits.slice(3)}`
                                onChange({ ...data, ssn: formatted })
                            }} />
                    </Field>
                    <Field label="Employer Identification Number (EIN)" id="w9_ein">
                        <Input id="w9_ein" value={data.ein || ''} placeholder="XX-XXXXXXX" inputMode="numeric"
                            disabled={!!data.ssn}
                            onChange={(e) => {
                                const digits = e.target.value.replace(/\D/g, '').slice(0, 9)
                                let formatted = digits
                                if (digits.length > 2) formatted = `${digits.slice(0, 2)}-${digits.slice(2)}`
                                onChange({ ...data, ein: formatted })
                            }} />
                    </Field>
                </div>
                {data.ssn && data.ein && (
                    <p className="text-xs text-red-500 mt-2">Please enter either SSN or EIN, not both.</p>
                )}
            </div>

            <div className="border-t pt-6">
                <p className="text-sm font-medium mb-3">Part II — Certification</p>
                <p className="text-xs text-muted-foreground mb-3">Under penalties of perjury, I certify that:</p>
                <ul className="text-xs text-muted-foreground space-y-2 mb-6 pl-4">
                    <li>1. The number shown on this form is my correct taxpayer identification number.</li>
                    <li>2. I am not subject to backup withholding.</li>
                    <li>3. I am a U.S. citizen or other U.S. person.</li>
                    <li>4. The FATCA code(s) entered on this form (if any) indicating that I am exempt from FATCA reporting is correct.</li>
                </ul>
                <p className="text-xs text-muted-foreground mb-4">Date: {today}</p>
                {saved ? (
                    <div className="flex items-center gap-2 text-[var(--primary-color)] text-sm font-medium">
                        <CheckCircle className="w-4 h-4" />
                        W-9 saved successfully
                    </div>
                ) : (
                    <Button onClick={onSave} disabled={!canSave} className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white px-8 disabled:opacity-50 disabled:cursor-not-allowed">
                        Review W-9
                    </Button>
                )}
            </div>
        </div>
    )
}

function NC4EZForm({ data, onChange, onSave, saved, companyName }) {
    const set = (key) => (e) => onChange({ ...data, [key]: e.target.value })

    const filingOptions = [
        { value: 'single', label: 'Single or Married Filing Separately' },
        { value: 'head', label: 'Head of Household' },
        { value: 'joint', label: 'Married Filing Jointly or Surviving Spouse' },
    ]

    const exempt3Ok = !data.exempt3 || (data.exempt3ConfirmA && data.exempt3ConfirmB)
    const canSave = data.firstName && data.lastName && isValidSsn(data.ssn) &&
        data.address && data.city && data.state && data.zip &&
        data.county && data.filingStatus && exempt3Ok

    return (
        <div className="space-y-6">
            <PlainLanguageIntro title="What is the NC-4EZ?">
                <p>
                    The NC-4EZ tells {companyName} how much North Carolina state income tax to take out of each paycheck. It is separate from the federal W-4.
                </p>
                <p>
                    <span className="font-medium">If you are unsure, enter 0 allowances.</span> That withholds a bit more tax, which usually comes back as a refund when you file.
                </p>
            </PlainLanguageIntro>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Personal Information</h3>
                <div className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="col-span-1">
                            <Field label="First name" id="nc4ez_firstName" required>
                                <Input id="nc4ez_firstName" value={data.firstName || ''} onChange={set('firstName')} placeholder="Maria" />
                            </Field>
                        </div>
                        <div className="col-span-1">
                            <Field label="M.I." id="nc4ez_mi">
                                <Input id="nc4ez_mi" value={data.middleInitial || ''} onChange={set('middleInitial')} placeholder="A" maxLength={1} />
                            </Field>
                        </div>
                        <div className="col-span-1">
                            <Field label="Last name" id="nc4ez_lastName" required>
                                <Input id="nc4ez_lastName" value={data.lastName || ''} onChange={set('lastName')} placeholder="Santos" />
                            </Field>
                        </div>
                    </div>
                    <Field label="Social Security Number" id="nc4ez_ssn" required
                        hint={data.ssn && !isValidSsn(data.ssn) ? 'Enter all 9 digits.' : undefined}>
                        <Input id="nc4ez_ssn" value={data.ssn || ''} onChange={(e) => {
                            const digits = e.target.value.replace(/\D/g, '').slice(0, 9)
                            let formatted = digits
                            if (digits.length > 5) formatted = `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`
                            else if (digits.length > 3) formatted = `${digits.slice(0, 3)}-${digits.slice(3)}`
                            onChange({ ...data, ssn: formatted })
                        }} placeholder="XXX-XX-XXXX" />
                    </Field>
                    <AddressAutocompleteField
                        label="Address Line 1"
                        value={data.address || ''}
                        onSelect={(parsed) => {
                            onChange({
                                ...data,
                                address: parsed.streetAddress || data.address,
                                city: parsed.city || data.city,
                                state: parsed.state || data.state,
                                zip: parsed.zip || data.zip,
                            })
                        }}
                        required
                    />
                    <Field label="Address Line 2" id="nc4ez_address2">
                        <Input id="nc4ez_address2" value={data.address2 || ''} onChange={set('address2')} placeholder="Apt 4B (if applicable)" />
                    </Field>
                    <div className="grid grid-cols-4 gap-4">
                        <div className="col-span-2">
                            <Field label="City" id="nc4ez_city" required>
                                <Input id="nc4ez_city" value={data.city || ''} onChange={set('city')} placeholder="Charlotte" />
                            </Field>
                        </div>
                        <div>
                            <Field label="State" id="nc4ez_state" required>
                                <StateSelect id="nc4ez_state" value={data.state || ''}
                                    onChange={(e) => onChange({ ...data, state: e.target.value })} required />
                            </Field>
                        </div>
                        <div>
                            <Field label="ZIP" id="nc4ez_zip" required>
                                <Input id="nc4ez_zip" value={data.zip || ''} inputMode="numeric" placeholder="28201" maxLength={5}
                                    onChange={(e) => onChange({ ...data, zip: e.target.value.replace(/\D/g, '').slice(0, 5) })} />
                            </Field>
                        </div>
                    </div>
                    <Field label="County (first 5 letters)" id="nc4ez_county" required>
                        <Input id="nc4ez_county" value={data.county || ''} onChange={set('county')} placeholder="Meckl" maxLength={5} />
                    </Field>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Filing Status <span className="text-red-500">*</span></h3>
                <div className="space-y-2">
                    {filingOptions.map((opt) => (
                        <RadioOption key={opt.value} value={opt.value} label={opt.label} checked={data.filingStatus === opt.value} onChange={(v) => onChange({ ...data, filingStatus: v })} />
                    ))}
                </div>
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Withholding</h3>
                <div className="space-y-4">
                    <Field label="Line 1 — Total number of allowances" id="nc4ez_allowances"
                        help={<HelpTip label="What is an allowance?">
                            <p>An allowance reduces how much state tax is withheld. More allowances means a larger paycheck now, but a greater chance you owe tax when you file. Fewer allowances means the opposite.</p>
                            <p>Enter 0 if you are unsure. The NC-4EZ is meant for simple situations. If you need to claim more, such as for dependents or itemized deductions, ask {companyName} about the full NC-4 form and see <a href="https://www.ncdor.gov" target="_blank" rel="noreferrer" className="underline font-medium">the NC Department of Revenue</a>.</p>
                        </HelpTip>}>
                        <Input id="nc4ez_allowances" inputMode="numeric" value={data.allowances || ''} onChange={(e) => onChange({ ...data, allowances: e.target.value.replace(/\D/g, '').slice(0, 2) })} placeholder="0" />
                    </Field>
                    <Field label="Line 2 — Additional amount to withhold each pay period ($)" id="nc4ez_additional"
                        help={<HelpTip>
                            <p>An extra dollar amount taken from every paycheck, on top of the normal amount. Most people leave this at 0.</p>
                        </HelpTip>}>
                        <Input id="nc4ez_additional" inputMode="decimal" value={data.additionalWithholding || ''} onChange={(e) => onChange({ ...data, additionalWithholding: cleanMoney(e) })} placeholder="0" />
                    </Field>
                </div>
            </div>

            <div>
                <h3 className="text-sm font-medium mb-4 pb-2 border-b">Exemptions <span className="text-xs font-normal text-muted-foreground">(optional)</span></h3>
                <div className="space-y-3">
                    <ExemptionNotice
                        year={taxYear}
                        exempt={data.exempt3 || false}
                        onExemptChange={(v) => onChange({ ...data, exempt3: v, exempt3ConfirmA: false, exempt3ConfirmB: false })}
                        confirmA={data.exempt3ConfirmA || false}
                        onConfirmA={(v) => onChange({ ...data, exempt3ConfirmA: v })}
                        confirmB={data.exempt3ConfirmB || false}
                        onConfirmB={(v) => onChange({ ...data, exempt3ConfirmB: v })}
                    />
                    <Checkbox
                        checked={data.exempt4 || false}
                        onChange={(v) => onChange({ ...data, exempt4: v })}
                        label="Line 4 — I certify that I am exempt under the Servicemembers Civil Relief Act"
                    />
                </div>
            </div>

            <div className="border-t pt-6">
                <p className="text-xs text-muted-foreground mb-4">
                    I certify, under penalties provided by law, that I am entitled to the number of withholding allowances claimed on Line 1 above, or if claiming exemption from withholding, that I am entitled to claim the exempt status on Line 3 or 4, whichever applies.
                </p>
                <p className="text-xs text-muted-foreground mb-4">Date: {today}</p>
                {saved ? (
                    <div className="flex items-center gap-2 text-[var(--primary-color)] text-sm font-medium">
                        <CheckCircle className="w-4 h-4" />
                        NC-4EZ saved successfully
                    </div>
                ) : (
                    <Button onClick={onSave} disabled={!canSave} className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white px-8 disabled:opacity-50 disabled:cursor-not-allowed">
                        Review NC-4EZ
                    </Button>
                )}
            </div>
        </div>
    )
}

export default function TaxFormsPage({ stepLabel, caregiver, companyId, companyData, onNext, setSaving, isPreview, personalInfo }) {
    const companyName = companyData?.company_name || 'your employer'

    const [requiredForms, setRequiredForms] = useState(null) // null = not loaded yet
    const [steps, setSteps] = useState([])
    const [currentStep, setCurrentStep] = useState(0)
    const [saved, setSaved] = useState({})
    const [confirming, setConfirming] = useState(null)
    const [reviewing, setReviewing] = useState(null)
    const [submitting, setSubmitting] = useState(false)
    const [submitError, setSubmitError] = useState('')
    const [i9Data, setI9Data] = useState(() => buildI9Autofill(caregiver, personalInfo))
    const [w4Data, setW4Data] = useState(() => buildW4Autofill(caregiver, personalInfo))
    const [w9Data, setW9Data] = useState(() => buildW9Autofill(caregiver, personalInfo))
    const [nc4ezData, setNc4ezData] = useState(() => buildNC4EZAutofill(caregiver, personalInfo))

    // Fetch which tax forms this caregiver's role/company requires
    useEffect(() => {
        if (!companyId || !caregiver?.role) return

        const loadRequiredForms = async () => {
            const { data, error } = await supabase
                .from('role_labels')
                .select('required_tax_forms')
                .eq('company_id', companyId)
                .eq('role_key', caregiver.role)
                .maybeSingle()

            const forms = (!error && data?.required_tax_forms?.length > 0)
                ? data.required_tax_forms
                : ['i9', 'w4', 'nc4ez'] // fallback default if role isn't configured

            setRequiredForms(forms)
            setSteps(forms.map(id => ({ id, ...STEP_DEFINITIONS[id] })))
            setSaved(Object.fromEntries(forms.map(id => [id, false])))
        }

        loadRequiredForms()
    }, [companyId, caregiver?.role])

    const isContractor = requiredForms?.includes('w9')

    useEffect(() => {
        if (!requiredForms || steps.length === 0) return

        const restoreSaved = async () => {
            const [{ data: taxData }, { data: docData }] = await Promise.all([
                supabase
                    .from('caregiver_tax_forms')
                    .select('*')
                    .eq('caregiver_id', caregiver.id)
                    .maybeSingle(),
                supabase
                    .from('caregiver_documents')
                    .select('document_type')
                    .eq('caregiver_id', caregiver.id)
                    .in('document_type', ['i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed'])
            ])

            const completedDocs = docData?.map(d => d.document_type) || []

            const restoredSaved = Object.fromEntries(
                requiredForms.map(id => [id, completedDocs.includes(`${id}_completed`)])
            )

            setSaved(restoredSaved)

            const firstUnsaved = steps.findIndex(s => !restoredSaved[s.id])
            setCurrentStep(firstUnsaved !== -1 ? firstUnsaved : steps.length - 1)
        }
        restoreSaved()
    }, [caregiver.id, requiredForms, steps.length])

    const allDone = steps.length > 0 && steps.every(s => saved[s.id])

    const invokeOrThrow = async (name, body) => {
        const result = await supabase.functions.invoke(name, { body })
        if (result.error) {
            const detail = await result.error.context.text().catch(() => result.error.message || '')
            throw new Error(detail || `${name} failed`)
        }
        return result
    }

    const upsertCompletedDoc = async (documentType, fileName, filePath) => {
        const { error } = await supabase
            .from('caregiver_documents')
            .upsert({
                caregiver_id: caregiver.id,
                company_id: companyId,
                document_type: documentType,
                file_name: fileName,
                file_path: filePath,
                mime_type: 'application/pdf',
            }, { onConflict: 'caregiver_id, document_type' })
        if (error) throw new Error(error.message)
    }

    const runSave = async (formId) => {
        const filePathPrefix = `${companyId}/${caregiver.id}`

        if (formId === 'i9') {
            await invokeOrThrow('save-ssn', {
                caregiverId: caregiver.id,
                ssn: i9Data.ssn?.replace(/-/g, '') || '',
                dob: i9Data.dob || '',
                ein: '',
            })
            await invokeOrThrow('generate-i9', {
                caregiverId: caregiver.id,
                i9Data: { ...i9Data, ssn: i9Data.ssn?.replace(/-/g, '') || '' }
            })

            await saveTaxFormData(caregiver.id, companyId, 'i9', { ...i9Data, ssn: '' })

            await upsertCompletedDoc('i9_completed', 'i9_completed.pdf', `${filePathPrefix}/i9_completed.pdf`)
            await supabase.from('audit_logs').insert({
                company_id: companyId,
                admin_id: null,
                admin_email: null,
                action: 'completed_i9_section1',
                caregiver_id: caregiver.id,
                caregiver_name: caregiver.name,
                metadata: { completed_at: new Date().toISOString() }
            })
        }

        if (formId === 'w4') {
            await invokeOrThrow('save-ssn', {
                caregiverId: caregiver.id,
                ssn: w4Data.ssn?.replace(/-/g, '') || '',
                dob: i9Data.dob || '',
                ein: '',
            })

            const combinedAddress = [w4Data.address || '', w4Data.address2 || '']
                .filter(Boolean)
                .join(', ')

            const w4ToSave = { ...w4Data, address: combinedAddress }

            await saveTaxFormData(caregiver.id, companyId, 'w4', w4ToSave)

            await invokeOrThrow('generate-w4', {
                caregiverId: caregiver.id,
                w4Data: { ...w4ToSave, ssn: w4Data.ssn?.replace(/-/g, '') || '' }
            })

        }

        if (formId === 'w9') {
            await invokeOrThrow('save-ssn', {
                caregiverId: caregiver.id,
                ssn: w9Data.ssn?.replace(/-/g, '') || '',
                dob: i9Data.dob || '',
                ein: w9Data.ein?.replace(/-/g, '') || '',
            })
            const combinedAddress = [w9Data.address || '', w9Data.address2 || '']
                .filter(Boolean)
                .join('\n')

            const w9ToSave = { ...w9Data, address: combinedAddress }

            await saveTaxFormData(caregiver.id, companyId, 'w9', w9ToSave)

            await invokeOrThrow('generate-w9', {
                caregiverId: caregiver.id,
                w9Data: {
                    ...w9ToSave,
                    ssn: w9Data.ssn?.replace(/-/g, '') || '',
                    ein: w9Data.ein?.replace(/-/g, '') || '',
                }
            })

        }

        if (formId === 'nc4ez') {
            const combinedAddress = [nc4ezData.address || '', nc4ezData.address2 || '']
                .filter(Boolean)
                .join(', ')

            await invokeOrThrow('generate-nc4ez', {
                caregiverId: caregiver.id,
                caregiverName: caregiver.name,
                nc4ezData: { ...nc4ezData, address: combinedAddress, ssn: nc4ezData.ssn?.replace(/-/g, '') || '' }
            })
        }
    }

    const handleSave = async (formId) => {
        setSaving(true)
        setSubmitting(true)
        setSubmitError('')

        try {
            await runSave(formId)
        } catch (err) {
            console.error(`Failed to save ${formId}:`, err)
            setSubmitError('We could not create your form. Nothing was submitted, so please try again. If this keeps happening, contact your employer.')
            setSaving(false)
            setSubmitting(false)
            return
        }

        setSaved(prev => ({ ...prev, [formId]: true }))
        setConfirming(null)
        setReviewing(null)

        if (formId === 'i9') setI9Data({})
        if (formId === 'w4') setW4Data({})
        if (formId === 'w9') setW9Data({})
        if (formId === 'nc4ez') setNc4ezData({})

        if (currentStep < steps.length - 1) {
            setCurrentStep(prev => prev + 1)
        }
        setSaving(false)
        setSubmitting(false)
    }

    const startReview = (formId) => {
        setSubmitError('')
        setReviewing(formId)
    }

    const reviewRowsFor = (formId) => {
        if (formId === 'i9') {
            const status = { '1': 'U.S. citizen', '2': 'Noncitizen national', '3': 'Lawful permanent resident', '4': 'Alien authorized to work' }[i9Data.citizenshipStatus]
            return [
                { label: 'Name', value: [i9Data.firstName, i9Data.middleInitial, i9Data.lastName].filter(Boolean).join(' ') },
                { label: 'Date of birth', value: i9Data.dob },
                { label: 'Social Security Number', value: maskSsn(i9Data.ssn) },
                { label: 'Address', value: [i9Data.address, i9Data.apt, formatCityStateZip(i9Data.city, i9Data.state, i9Data.zip)].filter(Boolean).join(', ') },
                { label: 'Email', value: i9Data.email },
                { label: 'Phone', value: i9Data.phone },
                { label: 'Status', value: status },
            ]
        }
        if (formId === 'w4') {
            const rows = [
                { label: 'Name', value: [w4Data.firstName, w4Data.lastName].filter(Boolean).join(' ') },
                { label: 'Address', value: [w4Data.address, w4Data.address2, w4Data.cityStateZip].filter(Boolean).join(', ') },
                { label: 'Social Security Number', value: maskSsn(w4Data.ssn) },
                { label: 'Filing status', value: FILING_LABELS[w4Data.filingStatus] },
                { label: 'First date of employment', value: w4Data.startDate },
            ]
            if (w4Data.adjust !== true) {
                rows.push({ label: 'Withholding', value: 'Standard (Steps 2–4 skipped)' })
            } else {
                rows.push(
                    { label: 'Step 2 — two jobs total', value: w4Data.multipleJobs ? 'Checked' : 'Not checked' },
                    { label: 'Step 3 — total credits', value: money(w4Data.totalCredits) },
                    { label: '4(a) Other income', value: money(w4Data.otherIncome) },
                    { label: '4(b) Deductions', value: money(w4Data.deductions) },
                    { label: '4(c) Extra withholding per pay period', value: money(w4Data.extraWithholding) },
                    { label: 'Exempt from withholding', value: w4Data.exempt ? 'Yes' : 'No' },
                )
            }
            return rows
        }
        if (formId === 'w9') {
            return [
                { label: 'Name', value: w9Data.name },
                { label: 'Business name', value: w9Data.businessName },
                { label: 'Tax classification', value: w9Data.taxClassification },
                { label: 'Address', value: [w9Data.address, w9Data.address2, w9Data.cityStateZip].filter(Boolean).join(', ') },
                { label: w9Data.ein ? 'EIN' : 'Social Security Number', value: w9Data.ein ? `••-•••${String(w9Data.ein).replace(/\D/g, '').slice(-4)}` : maskSsn(w9Data.ssn) },
            ]
        }
        return [
            { label: 'Name', value: [nc4ezData.firstName, nc4ezData.middleInitial, nc4ezData.lastName].filter(Boolean).join(' ') },
            { label: 'Social Security Number', value: maskSsn(nc4ezData.ssn) },
            { label: 'Address', value: [nc4ezData.address, nc4ezData.address2, formatCityStateZip(nc4ezData.city, nc4ezData.state, nc4ezData.zip)].filter(Boolean).join(', ') },
            { label: 'County', value: nc4ezData.county },
            { label: 'Filing status', value: FILING_LABELS[nc4ezData.filingStatus] },
            { label: 'Line 1 — Allowances', value: nc4ezData.allowances || '0' },
            { label: 'Line 2 — Additional withholding', value: money(nc4ezData.additionalWithholding) },
            { label: 'Line 3 — Exempt', value: nc4ezData.exempt3 ? 'Yes' : 'No' },
            { label: 'Line 4 — Servicemembers Civil Relief Act', value: nc4ezData.exempt4 ? 'Yes' : 'No' },
        ]
    }

    if (requiredForms === null || steps.length === 0) {
        return (
            <div className="max-w-2xl mx-auto py-16 px-8 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--primary-color)] mr-2" />
                <p className="text-muted-foreground">Loading tax forms...</p>
            </div>
        )
    }

    const step = steps[currentStep]

    if (isPreview) {
        return (
            <div className="max-w-2xl mx-auto py-8 md:py-16 px-4 md:px-8">
                <div className="flex items-center gap-2 mb-2">
                    <FileText className="w-5 h-5 text-[var(--primary-color)]" />
                    <span className="text-[var(--primary-color)] font-medium">{stepLabel}</span>
                </div>
                <h1 className="text-3xl font-bold mb-2">Tax Forms</h1>
                <div className="border border-border rounded-xl p-8 mt-6 flex items-center justify-center min-h-[200px]">
                    <p className="text-sm text-muted-foreground">Tax form data is hidden in preview mode.</p>
                </div>
            </div>
        )
    }

    return (
        <div className="max-w-2xl mx-auto py-8 md:py-16 px-4 md:px-8">
            <div className="flex items-center gap-2 mb-2">
                <FileText className="w-5 h-5 text-[var(--primary-color)]" />
                <span className="text-[var(--primary-color)] font-medium">{stepLabel}</span>
            </div>
            <h1 className="text-3xl font-bold mb-2">Tax Forms</h1>
            <p className="text-muted-foreground mb-6">
                Please complete all {steps.length} tax forms below. These are required for payroll setup. Please note that for security reasons, this page WILL NOT automatically save your data. Please make sure you click "Save & Continue" at the bottom of the page to ensure your tax data is saved.
            </p>

            <div className="flex gap-2 mb-8 flex-wrap">
                {steps.map((s, i) => (
                    <button
                        key={s.id}
                        onClick={() => (saved[s.id] || i === currentStep) && setCurrentStep(i)}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${i === currentStep
                            ? 'bg-[var(--primary-color)] text-white border-[var(--primary-color)]'
                            : saved[s.id]
                                ? 'bg-[var(--secondary-bg)] text-[var(--primary-color)] border-[var(--primary-color)] cursor-pointer'
                                : 'bg-muted text-muted-foreground border-border opacity-50 cursor-not-allowed'
                            }`}
                    >
                        {saved[s.id] ? '✓ ' : ''}{s.title}
                    </button>
                ))}
            </div>

            <div className="border border-border rounded-xl p-4 md:p-8 mb-6">
                <div className="mb-6">
                    <h2 className="text-xl font-semibold">{step.title}</h2>
                    <p className="text-sm text-muted-foreground">{step.subtitle}</p>
                </div>

                <div className="relative">
                    {saved[step.id] && confirming !== step.id && (
                        <div
                            className="absolute inset-0 z-10 backdrop-blur-sm bg-white/60 rounded-lg flex items-center justify-center cursor-pointer"
                            onClick={() => setConfirming(step.id)}
                        >
                            <div className="text-center px-6">
                                <CheckCircle className="w-8 h-8 text-[var(--primary-color)] mx-auto mb-2" />
                                <p className="text-sm font-medium text-[var(--primary-color)]">Form submitted</p>
                                <p className="text-xs text-muted-foreground mt-1">Click to modify</p>
                            </div>
                        </div>
                    )}

                    {confirming === step.id && (
                        <div className="absolute inset-0 z-20 bg-white/95 rounded-lg flex items-center justify-center">
                            <div className="text-center max-w-sm px-6">
                                <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-4">
                                    <AlertTriangle className="w-6 h-6 text-amber-600" />
                                </div>
                                <h3 className="font-semibold mb-2">Tax Form Already Submitted</h3>
                                <p className="text-sm text-muted-foreground mb-6">
                                    You've already completed and submitted this tax form. If you continue,
                                    your data will be erased and you will have to re-enter your information
                                    for security and compliance purposes.
                                </p>
                                <div className="flex gap-3 justify-center">
                                    <button
                                        onClick={() => setConfirming(null)}
                                        className="px-4 py-2 text-sm border border-border rounded-lg hover:bg-muted transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        onClick={() => {
                                            setSaved(prev => ({ ...prev, [step.id]: false }))
                                            setConfirming(null)
                                            if (step.id === 'i9') setI9Data({})
                                            if (step.id === 'w4') setW4Data({})
                                            if (step.id === 'w9') setW9Data({})
                                            if (step.id === 'nc4ez') setNc4ezData({})
                                        }}
                                        className="px-4 py-2 text-sm bg-red-500 hover:bg-red-600 text-white rounded-lg transition-colors"
                                    >
                                        Yes, Re-enter Form
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {reviewing === step.id && !saved[step.id] ? (
                        <ReviewPanel
                            title={step.title}
                            rows={reviewRowsFor(step.id)}
                            onBack={() => setReviewing(null)}
                            onConfirm={() => handleSave(step.id)}
                            submitting={submitting}
                            error={submitError}
                        />
                    ) : (
                        <>
                            {step.id === 'i9' && (
                                <I9Form data={i9Data} onChange={setI9Data} onSave={() => startReview('i9')} saved={saved.i9} companyName={companyName} />
                            )}
                            {step.id === 'w4' && (
                                <W4Form data={w4Data} onChange={setW4Data} onSave={() => startReview('w4')} saved={saved.w4} companyName={companyName} />
                            )}
                            {step.id === 'nc4ez' && (
                                <NC4EZForm data={nc4ezData} onChange={setNc4ezData} onSave={() => startReview('nc4ez')} saved={saved.nc4ez} companyName={companyName} />
                            )}
                            {step.id === 'w9' && (
                                <W9Form data={w9Data} onChange={setW9Data} onSave={() => startReview('w9')} saved={saved.w9} companyName={companyName} />
                            )}
                        </>
                    )}
                </div>
            </div>

            <div className="flex items-center justify-between mb-8">
                <Button variant="outline" onClick={() => setCurrentStep(prev => prev - 1)} disabled={currentStep === 0} className="gap-2 disabled:opacity-50">
                    <ChevronLeft className="w-4 h-4" />
                    <span className='hidden sm:inline'>Previous</span>
                </Button>
                <div className="flex gap-1.5">
                    {steps.map((_, i) => (
                        <div key={i} className={`w-2 h-2 rounded-full transition-colors ${i === currentStep ? 'bg-[var(--primary-color)]' : saved[steps[i].id] ? 'bg-[var(--primary-color)]/40' : 'bg-muted-foreground/30'}`} />
                    ))}
                </div>
                <Button onClick={() => setCurrentStep(prev => prev + 1)} disabled={currentStep === steps.length - 1 || !saved[steps[currentStep].id]} className="gap-2 bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white disabled:opacity-50">
                    <span className='hidden sm:inline'>Next</span>
                    <ChevronRight className="w-4 h-4" />
                </Button>
            </div>

            {!allDone && <p className="text-sm text-muted-foreground mb-4">Please complete all tax forms to continue.</p>}
            <Button onClick={onNext} disabled={!allDone} className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white px-8 disabled:opacity-50 disabled:cursor-not-allowed">
                Save & Continue
            </Button>
        </div>
    )
}