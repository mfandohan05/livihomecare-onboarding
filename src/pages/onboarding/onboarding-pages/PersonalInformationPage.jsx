import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { UserRound } from 'lucide-react'
import { formatPhone, formatZip, formatDOB, splitName } from '@/lib/formUtils'
import StateSelect from '@/components/global/StateSelect'
import AddressAutocompleteField from '@/components/global/AddressAutocompleteField'
import SmsConsentSection from '@/components/sms/SmsConsentSection'
import { employerDisclosure, loadSmsStatus, saveEmployerConsent, saveSmsConsent } from '@/lib/smsConsent'
import { normalizePhoneE164 } from '@/lib/smsText'
import { toast } from 'sonner'

const buildInitialFormData = (initialData, caregiver) => {
    const data = initialData || {}
    const { firstName, lastName } = splitName(caregiver?.name)
    return {
        lastName: data.lastName || lastName,
        firstName: data.firstName || firstName,
        streetAddress: data.streetAddress || '',
        addressLine2: data.addressLine2 || '',
        city: data.city || '',
        state: data.state || '',
        zip: data.zip || '',
        primaryPhone: data.primaryPhone || caregiver?.phone || '',
        secondaryPhone: data.secondaryPhone || '',
        email: data.email || caregiver?.email || '',
        smsConsent: data.smsConsent,
        smsConsentPhone: data.smsConsentPhone,
        employerSmsConsent: data.employerSmsConsent,
        employerSmsPhone: data.employerSmsPhone,

        primaryEmergencyLastName: '',
        primaryEmergencyFirstName: '',
        primaryEmergencyStreetAddress: '',
        primaryEmergencyAddressLine2: '',
        primaryEmergencyCity: '',
        primaryEmergencyState: '',
        primaryEmergencyZip: '',
        primaryEmergencyPrimaryPhone: '',
        primaryEmergencySecondaryPhone: '',
        primaryEmergencyEmail: '',
        primaryEmergencyRelationship: '',

        secondaryEmergencyLastName: '',
        secondaryEmergencyFirstName: '',
        secondaryEmergencyStreetAddress: '',
        secondaryEmergencyAddressLine2: '',
        secondaryEmergencyCity: '',
        secondaryEmergencyState: '',
        secondaryEmergencyZip: '',
        secondaryEmergencyPrimaryPhone: '',
        secondaryEmergencySecondaryPhone: '',
        secondaryEmergencyEmail: '',
        secondaryEmergencyRelationship: '',
    }
}

export default function PersonalInformationPage({ stepLabel, onNext, initialData, onChange, isPreview, companyData, caregiver, previewSmsStatus }) {
    const [formData, setFormData] = useState(() => buildInitialFormData(initialData, caregiver))

    const [smsStatus, setSmsStatus] = useState(previewSmsStatus ?? null)
    const [smsError, setSmsError] = useState(null)
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        if (isPreview || previewSmsStatus || !caregiver?.company_id) return
        let cancelled = false
        loadSmsStatus(caregiver.company_id).then((data) => {
            if (!cancelled) setSmsStatus(data)
        })
        return () => { cancelled = true }
    }, [isPreview, previewSmsStatus, caregiver?.company_id])

    const mobile = normalizePhoneE164(formData.primaryPhone)
    const blocked = !!smsStatus?.blocked && mobile === normalizePhoneE164(caregiver?.phone)
    const smsChecked = !blocked && (
        formData.smsConsent === undefined
            ? smsStatus?.status === 'subscribed' && smsStatus.phone === mobile
            : formData.smsConsent && formData.smsConsentPhone === mobile
    )
    const numberChanged = !smsChecked && !!formData.smsConsentPhone && formData.smsConsentPhone !== mobile

    const employerChecked = !blocked && (
        formData.employerSmsConsent === undefined
            ? smsStatus?.employerStatus === 'subscribed' && mobile === normalizePhoneE164(caregiver?.phone)
            : formData.employerSmsConsent && formData.employerSmsPhone === mobile
    )

    const toggleEmployerConsent = (value) => {
        if (value && !mobile) {
            setSmsError('Enter a valid US mobile number to receive text messages.')
            return
        }
        setSmsError(null)
        const updated = { ...formData, employerSmsConsent: value, employerSmsPhone: mobile }
        setFormData(updated)
        onChange(updated)
    }

    const toggleSmsConsent = (value) => {
        if (value && !mobile) {
            setSmsError('Enter a valid US mobile number to receive text messages.')
            return
        }
        setSmsError(null)
        const updated = { ...formData, smsConsent: value, smsConsentPhone: mobile }
        setFormData(updated)
        onChange(updated)
    }

    useEffect(() => {
        if (initialData && Object.keys(initialData).length > 0) {
            setFormData(initialData)
        }
    }, [initialData])

    const handleChange = (e) => {
        let value = e.target.value;
        const name = e.target.name;

        if (name.toLowerCase().includes('phone')) {
            value = formatPhone(value);
        }


        const updated = { ...formData, [name]: value }
        if (name === 'primaryPhone') {
            setSmsError(null)
            if (updated.smsConsent && normalizePhoneE164(value) !== updated.smsConsentPhone) {
                updated.smsConsent = false
            }
            if (updated.employerSmsConsent && normalizePhoneE164(value) !== updated.employerSmsPhone) {
                updated.employerSmsConsent = false
            }
        }
        setFormData(updated)
        onChange(updated)
    }

    const saveSms = async () => {
        const data = await saveSmsConsent({
            companyId: caregiver.company_id,
            consent: smsChecked,
            phone: formData.primaryPhone,
            source: 'onboarding',
        })
        const employer = data.ok && data.employerAvailable
            ? await saveEmployerConsent({ companyId: caregiver.company_id, consent: employerChecked, phone: formData.primaryPhone })
            : data
        const wanted = smsChecked || employerChecked
            || smsStatus?.status === 'subscribed' || smsStatus?.employerStatus === 'subscribed'
        if (!employer.ok && wanted) {
            toast.error(employer.blocked
                ? employer.error
                : 'We could not save your text message preference. You can update it later from My Profile.')
        }
    }

    const handleSubmit = async (e) => {
        e.preventDefault()
        if (smsChecked || employerChecked) {
            setSaving(true)
            await saveSms()
            setSaving(false)
        } else {
            saveSms()
        }
        onNext()
    }

    if (isPreview) {
        return (
            <div className="max-w-2xl mx-auto py-8 md:py-16 px-4 md:px-8">
                <div className="flex items-center gap-2 mb-2">
                    <UserRound className="w-5 h-5 text-[var(--primary-color)]" />
                    <span className="text-[var(--primary-color)] font-medium">{stepLabel}</span>
                </div>
                <h1 className="text-3xl font-bold mb-2">Personal Information</h1>
                <div className="border border-border rounded-xl p-8 mt-6 flex items-center justify-center min-h-[200px]">
                    <p className="text-sm text-muted-foreground">Personal information data is hidden in preview mode.</p>
                </div>
            </div>
        )
    }

    return (
        <div className="max-w-2xl mx-auto py-16 px-4 sm:px-8">
            <div className="flex items-center gap-2 mb-2">
                <UserRound className="w-5 h-5 text-[var(--primary-color)]" />
                <span className="text-[var(--primary-color)] font-medium">{stepLabel}</span>
            </div>

            <h1 className="text-3xl font-bold mb-2">Personal Information</h1>
            <p className="text-muted-foreground mb-8">
                Please fill out all fields accurately. This information will be kept on file at {companyData.company_name}.
            </p>

            <form onSubmit={handleSubmit} className="space-y-10">

                <div>
                    <h2 className="text-lg font-medium mb-4 pb-2 border-b">Employee Information</h2>
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="firstName">First name</Label>
                                <Input
                                    id="firstName"
                                    name="firstName"
                                    placeholder="Maria"
                                    value={formData.firstName}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="lastName">Last name</Label>
                                <Input
                                    id="lastName"
                                    name="lastName"
                                    placeholder="Santos"
                                    value={formData.lastName}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <AddressAutocompleteField
                                label="Address Line 1"
                                value={formData.streetAddress}
                                onSelect={(parsed) => {
                                    setFormData(prev => ({
                                        ...prev,
                                        streetAddress: parsed.streetAddress,
                                        city: parsed.city,
                                        state: parsed.state,
                                        zip: parsed.zip,
                                    }))
                                }}
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="addressLine2">Address Line 2</Label>
                            <Input
                                id="addressLine2"
                                name="addressLine2"
                                placeholder=""
                                value={formData.addressLine2}
                                onChange={handleChange}
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="space-y-2 col-span-1">
                                <Label htmlFor="city">City</Label>
                                <Input
                                    id="city"
                                    name="city"
                                    placeholder="Charlotte"
                                    value={formData.city}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                            <div className="space-y-2 col-span-1">
                                <Label htmlFor="state">State</Label>
                                <StateSelect
                                    id="state"
                                    name="state"
                                    placeholder="NC"
                                    maxLength={2}
                                    value={formData.state}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                            <div className="space-y-2 col-span-1">
                                <Label htmlFor="zip">ZIP code</Label>
                                <Input
                                    id="zip"
                                    name="zip"
                                    placeholder="28201"
                                    maxLength={5}
                                    value={formData.zip}
                                    onChange={(e) => {
                                        const digits = e.target.value.replace(/\D/g, '').slice(0, 5);
                                        handleChange({ target: { name: 'zip', value: digits } })
                                    }}
                                    required
                                />
                            </div>
                        </div>

                        <div id="mobile-phone" className="space-y-3">
                            <div className="space-y-2">
                                <Label htmlFor="primaryPhone">Mobile phone number</Label>
                                <Input
                                    id="primaryPhone"
                                    name="primaryPhone"
                                    type="tel"
                                    inputMode="tel"
                                    autoComplete="tel"
                                    placeholder="(704) 555-0123"
                                    value={formData.primaryPhone}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                            <SmsConsentSection
                                checked={smsChecked}
                                onCheckedChange={toggleSmsConsent}
                                disabled={blocked}
                                error={smsError}
                                notice={
                                    blocked
                                        ? 'This number replied STOP. Reply START to our last text message before subscribing again.'
                                        : numberChanged
                                            ? 'Your number changed. Check the box to receive texts at the new number.'
                                            : null
                                }
                            />
                            {smsStatus?.employerAvailable && (
                                <SmsConsentSection
                                    id="employerSmsConsent"
                                    heading={`Shifts and updates from ${companyData.company_name}`}
                                    disclosure={employerDisclosure(companyData.company_name)}
                                    optionalText="Optional and separate from the notifications above. Not a condition of employment."
                                    checked={employerChecked}
                                    onCheckedChange={toggleEmployerConsent}
                                    disabled={blocked}
                                />
                            )}
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="secondaryPhone">Secondary phone</Label>
                            <Input
                                id="secondaryPhone"
                                name="secondaryPhone"
                                type="tel"
                                inputMode="tel"
                                placeholder="(704) 555-0456"
                                value={formData.secondaryPhone}
                                onChange={handleChange}
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="email">Email address</Label>
                            <Input
                                id="email"
                                name="email"
                                type="email"
                                placeholder="maria@email.com"
                                value={formData.email}
                                onChange={handleChange}
                                required
                            />
                        </div>
                    </div>
                </div>

                <div>
                    <h2 className="text-lg font-medium mb-4 pb-2 border-b">Primary Emergency Contact</h2>
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="primaryEmergencyFirstName">First name</Label>
                                <Input
                                    id="primaryEmergencyFirstName"
                                    name="primaryEmergencyFirstName"
                                    placeholder="John"
                                    value={formData.primaryEmergencyFirstName}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="primaryEmergencyLastName">Last name</Label>
                                <Input
                                    id="primaryEmergencyLastName"
                                    name="primaryEmergencyLastName"
                                    placeholder="Santos"
                                    value={formData.primaryEmergencyLastName}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <AddressAutocompleteField
                                label="Address Line 1"
                                value={formData.primaryEmergencyStreetAddress}
                                onSelect={(parsed) => {
                                    setFormData(prev => ({
                                        ...prev,
                                        primaryEmergencyStreetAddress: parsed.streetAddress,
                                        primaryEmergencyCity: parsed.city,
                                        primaryEmergencyState: parsed.state,
                                        primaryEmergencyZip: parsed.zip,
                                    }))
                                }}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="primaryEmergencyAddressLine2">Address Line 2</Label>
                            <Input
                                id="primaryEmergencyAddressLine2"
                                name="primaryEmergencyAddressLine2"
                                placeholder=""
                                value={formData.primaryEmergencyAddressLine2}
                                onChange={handleChange}
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="space-y-2 col-span-1">
                                <Label htmlFor="primaryEmergencyCity">City</Label>
                                <Input
                                    id="primaryEmergencyCity"
                                    name="primaryEmergencyCity"
                                    placeholder="Charlotte"
                                    value={formData.primaryEmergencyCity}
                                    onChange={handleChange}
                                />
                            </div>
                            <div className="space-y-2 col-span-1">
                                <Label htmlFor="primaryEmergencyState">State</Label>
                                <StateSelect
                                    id="primaryEmergencyState"
                                    name="primaryEmergencyState"
                                    placeholder="NC"
                                    maxLength={2}
                                    value={formData.primaryEmergencyState}
                                    onChange={handleChange}
                                />
                            </div>
                            <div className="space-y-2 col-span-1">
                                <Label htmlFor="primaryEmergencyZip">ZIP code</Label>
                                <Input
                                    id="primaryEmergencyZip"
                                    name="primaryEmergencyZip"
                                    placeholder="28201"
                                    maxLength={5}
                                    inputMode="numeric"
                                    value={formData.primaryEmergencyZip}
                                    onChange={(e) => {
                                        const digits = e.target.value.replace(/\D/g, '').slice(0, 5);
                                        handleChange({ target: { name: 'primaryEmergencyZip', value: digits } })
                                    }}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="primaryEmergencyPrimaryPhone">Primary phone</Label>
                                <Input
                                    id="primaryEmergencyPrimaryPhone"
                                    name="primaryEmergencyPrimaryPhone"
                                    type="tel"
                                    inputMode="tel"
                                    placeholder="(704) 555-0123"
                                    value={formData.primaryEmergencyPrimaryPhone}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="primaryEmergencySecondaryPhone">Secondary phone</Label>
                                <Input
                                    id="primaryEmergencySecondaryPhone"
                                    name="primaryEmergencySecondaryPhone"
                                    type="tel"
                                    inputMode="tel"
                                    placeholder="(704) 555-0456"
                                    value={formData.primaryEmergencySecondaryPhone}
                                    onChange={handleChange}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="primaryEmergencyEmail">Email</Label>
                                <Input
                                    id="primaryEmergencyEmail"
                                    name="primaryEmergencyEmail"
                                    type="email"
                                    placeholder="john@email.com"
                                    value={formData.primaryEmergencyEmail}
                                    onChange={handleChange}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="primaryEmergencyRelationship">Relationship to employee</Label>
                                <Input
                                    id="primaryEmergencyRelationship"
                                    name="primaryEmergencyRelationship"
                                    placeholder="Spouse, Parent, Sibling..."
                                    value={formData.primaryEmergencyRelationship}
                                    onChange={handleChange}
                                    required
                                />
                            </div>
                        </div>
                    </div>
                </div>

                <div>
                    <h2 className="text-lg font-medium mb-4 pb-2 border-b">Secondary Emergency Contact</h2>
                    <p className="text-sm text-muted-foreground mb-4">Optional but recommended.</p>
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="secondaryEmergencyFirstName">First name</Label>
                                <Input
                                    id="secondaryEmergencyFirstName"
                                    name="secondaryEmergencyFirstName"
                                    placeholder="Jane"
                                    value={formData.secondaryEmergencyFirstName}
                                    onChange={handleChange}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="secondaryEmergencyLastName">Last name</Label>
                                <Input
                                    id="secondaryEmergencyLastName"
                                    name="secondaryEmergencyLastName"
                                    placeholder="Santos"
                                    value={formData.secondaryEmergencyLastName}
                                    onChange={handleChange}
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <AddressAutocompleteField
                                label="Address Line 1"
                                value={formData.secondaryEmergencyStreetAddress}
                                onSelect={(parsed) => {
                                    setFormData(prev => ({
                                        ...prev,
                                        secondaryEmergencyStreetAddress: parsed.streetAddress,
                                        secondaryEmergencyCity: parsed.city,
                                        secondaryEmergencyState: parsed.state,
                                        secondaryEmergencyZip: parsed.zip,
                                    }))
                                }}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="secondaryEmergencyAddressLine2">Address Line 2</Label>
                            <Input
                                id="secondaryEmergencyAddressLine2"
                                name="secondaryEmergencyAddressLine2"
                                placeholder=""
                                value={formData.secondaryEmergencyAddressLine2}
                                onChange={handleChange}
                            />
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="space-y-2 col-span-1">
                                <Label htmlFor="secondaryEmergencyCity">City</Label>
                                <Input
                                    id="secondaryEmergencyCity"
                                    name="secondaryEmergencyCity"
                                    placeholder="Charlotte"
                                    value={formData.secondaryEmergencyCity}
                                    onChange={handleChange}
                                />
                            </div>
                            <div className="space-y-2 col-span-1">
                                <Label htmlFor="secondaryEmergencyState">State</Label>
                                <StateSelect
                                    id="secondaryEmergencyState"
                                    name="secondaryEmergencyState"
                                    placeholder="NC"
                                    maxLength={2}
                                    value={formData.secondaryEmergencyState}
                                    onChange={handleChange}
                                />
                            </div>
                            <div className="space-y-2 col-span-1">
                                <Label htmlFor="secondaryEmergencyZip">ZIP code</Label>
                                <Input
                                    id="secondaryEmergencyZip"
                                    name="secondaryEmergencyZip"
                                    placeholder="28201"
                                    maxLength={5}
                                    value={formData.secondaryEmergencyZip}
                                    inputMode="numeric"
                                    onChange={(e) => {
                                        const digits = e.target.value.replace(/\D/g, '').slice(0, 5);
                                        handleChange({ target: { name: 'secondaryEmergencyZip', value: digits } })
                                    }}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="secondaryEmergencyPrimaryPhone">Primary phone</Label>
                                <Input
                                    id="secondaryEmergencyPrimaryPhone"
                                    name="secondaryEmergencyPrimaryPhone"
                                    type="tel"
                                    inputMode="tel"
                                    placeholder="(704) 555-0123"
                                    value={formData.secondaryEmergencyPrimaryPhone}
                                    onChange={handleChange}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="secondaryEmergencySecondaryPhone">Secondary phone</Label>
                                <Input
                                    id="secondaryEmergencySecondaryPhone"
                                    name="secondaryEmergencySecondaryPhone"
                                    type="tel"
                                    inputMode="tel"
                                    placeholder="(704) 555-0456"
                                    value={formData.secondaryEmergencySecondaryPhone}
                                    onChange={handleChange}
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="secondaryEmergencyEmail">Email</Label>
                                <Input
                                    id="secondaryEmergencyEmail"
                                    name="secondaryEmergencyEmail"
                                    type="email"
                                    placeholder="jane@email.com"
                                    value={formData.secondaryEmergencyEmail}
                                    onChange={handleChange}
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="secondaryEmergencyRelationship">Relationship to employee</Label>
                                <Input
                                    id="secondaryEmergencyRelationship"
                                    name="secondaryEmergencyRelationship"
                                    placeholder="Spouse, Parent, Sibling..."
                                    value={formData.secondaryEmergencyRelationship}
                                    onChange={handleChange}
                                />
                            </div>
                        </div>
                    </div>
                </div>

                <Button
                    type="submit"
                    disabled={saving}
                    className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white px-8"
                >
                    Save & Continue
                </Button>

            </form>
        </div>
    )
}