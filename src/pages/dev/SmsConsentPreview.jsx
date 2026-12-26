import { useState } from 'react'
import { useParams } from 'react-router-dom'
import VerifyIdentity from '@/components/onboarding/VerifyIdentity'
import PersonalInformationPage from '@/pages/onboarding/onboarding-pages/PersonalInformationPage'
import SmsSignupBanner from '@/components/sms/SmsSignupBanner'
import SmsPreferences from '@/components/sms/SmsPreferences'
import companyLogo from '@/assets/logo.png'

const smsOption = { smsAvailable: true, maskedPhone: '***-***-0123' }
const caregiver = { name: 'Maria Santos', email: 'maria@example.com', phone: '(704) 555-0123' }
const companyData = { company_name: 'Sample Home Care' }
const profileStatus = { status: 'not_subscribed', employerStatus: 'not_subscribed', employerAvailable: true, blocked: false }

export default function SmsConsentPreview() {
    const { screen } = useParams()
    const [personalInfo, setPersonalInfo] = useState({})

    if (screen === 'verify') {
        return (
            <VerifyIdentity
                token="preview"
                firstName="Maria"
                companyName={companyData.company_name}
                maskedEmail="m****@example.com"
                previewSmsOption={smsOption}
                previewChannel="sms"
                onVerified={() => {}}
            />
        )
    }

    if (screen === 'profile') {
        return (
            <div className="min-h-screen bg-muted/30 px-4 py-10">
                <div className="w-full max-w-2xl mx-auto">
                    <SmsSignupBanner caregiver={caregiver} preview={profileStatus} />
                    <SmsPreferences caregiver={caregiver} companyName={companyData.company_name} preview={profileStatus} />
                </div>
            </div>
        )
    }

    return (
        <div>
            <header className="flex justify-center border-b py-4">
                <img src={companyLogo} alt="Ready, Set, Onboard!" className="h-16 w-auto" />
            </header>
            <PersonalInformationPage
                stepLabel="Step 3 of 10"
                companyData={companyData}
                caregiver={caregiver}
                previewSmsStatus={profileStatus}
                initialData={personalInfo}
                onChange={setPersonalInfo}
                onNext={() => {}}
            />
        </div>
    )
}
