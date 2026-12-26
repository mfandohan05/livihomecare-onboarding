import { useState, useEffect, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'
import { functionError } from '@/lib/functionError'
import { Button } from '@/components/ui/button'
import { ArrowLeft, Upload, Eye, EyeOff, Loader2, CheckCircle, Pencil, CalendarClock, Mail } from 'lucide-react'
import {
    AlertDialog,
    AlertDialogContent,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogDescription,
} from '@/components/ui/alert-dialog'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { Label } from '@/components/ui/label'
import { formatPhone } from '@/lib/formUtils'
import { formatPayRate } from '@/lib/formUtils'
import { logImportantAction } from '@/lib/logAction'
import { useCompany } from '@/context/CompanyContext'
import ExpirationDateDialog from '@/components/global/ExpirationDateDialog'
import { ExpirationBadge } from '@/components/admin/ExpirationBadge'
import HowDoesThisWork from '@/components/help/HowDoesThisWork'
import AdminSmsStatus from '@/components/sms/AdminSmsStatus'
import AdminCaregiverTraining from '@/components/training/AdminCaregiverTraining'
import {
    EXPIRATION_REQUIRED_TYPES,
    collapseAliasedDocuments,
    findDocumentByType,
    formatDateOnly,
    isTrackedDocumentType,
    toDateOnly,
    toExpirationTimestamp,
} from '@/lib/documentExpiration'

const statusColor = (status, source) => {
    if (source === 'imported' && status === 'completed') return 'text-sky-700 bg-sky-50'
    if (status === 'completed') return 'text-[#577C09] bg-[#E8F0D0]'
    if (status === 'in_progress') return 'text-amber-700 bg-amber-50'
    if (status === 'cancelled') return 'text-red-700 bg-red-50'
    return 'text-muted-foreground bg-muted'
}

const statusLabel = (status, source) => {
    if (source === 'imported' && status === 'completed') return 'Imported'
    if (status === 'completed') return 'Completed'
    if (status === 'in_progress') return 'In Progress'
    if (status === 'cancelled') return 'Cancelled'
    return 'Pending'
}

const roleLabel = (role) => {
    const labels = {
        caregiver: 'Caregiver',
        nurse_prn: 'Nurse (PRN)',
        nurse_director: 'Nurse (Director)',
        other: 'Other'
    }

    return labels[role] || role;
}

const docLabel = (type) => {
    const labels = {
        wotc_disclosure: 'WOTC Disclosure Form',
        independent_contractor_agreement: 'Independent Contractor Agreement',
        contractor_agreement: "Contractor Agreement",
        non_compete: "Non-Compete Agreement",
        reference_check: "Reference Check",
        // non_compete: "Non-Compete Agreement",
        driversLicense: "Driver's License",
        carInsurance: 'Car Insurance',
        tbTest: 'TB Test',
        socialSecurityCard: 'Social Security Card / Other Supporting I-9 Documentation',
        bloodbornePathogens: "Bloodborne Pathogens Training Certificate",
        badgePhoto: 'Badge Photo',
        certifications: 'Certifications',
        nursingLicense: 'Nursing License',
        i9_completed: 'Form I-9 (Completed)',
        w4_completed: 'Form W-4 (Completed)',
        w9_completed: 'Form W-9 (Completed)',
        nc4ez_completed: 'NC-4EZ (Completed)',
        offer_letter_other: 'Offer Letter (Custom)',
        bloodborne_certificate: 'Bloodborne Pathogens Certificate',
        drug_test_policy_signed: 'Drug Test Policy (Signed)',
        drug_test_policy: 'Drug Test Policy (Signed)',
        criminal_background_check_signed: 'Criminal Background Check (Signed)',
        new_hire_notification_signed: 'New Hire Notification (Signed)',
        new_hire_notification: 'New Hire Notification (Signed)',
        orientation_checklist_signed: 'Orientation Checklist (Signed)',
        pre_employment_orientation: "Orientation Checklist (Signed)",
        non_compete_signed: 'Non-Compete Agreement (Signed)',
        hep_b_declination_signed: 'Hep B Declination (Signed)',
        hepb_status: 'Hep B Declination (Signed)',
        offer_letter_generated: "Generated Offer Letter",
        direct_deposit_authorization: 'Direct Deposit Authorization',
        job_description: "Job Description Form",
        criminal_background_check: "Criminal Background Check (Signed)",
        "criminal-background-results": "Criminal Background Check Results",
        "nc-healthcare-personnel-check": "NC Health Care Personnel Registry Check",
        resume: "Resume",
        competency_skills_assessment: "Competency Skills Assessment",
        oig_exclusion: "OIG Exclusion Screening Result",
        drug_test_results: "Drug Test Result",
        employee_policy_manual: "Employee Policy Manual (Signed)",
        fraud_waste_abuse: "Fraud, Waste, & Abuse",
    }
    return labels[type] || type
}

const DOCUMENT_CATEGORIES = [
    {
        key: 'caregiver_uploaded',
        label: 'Caregiver-Uploaded Documents',
        types: ['driversLicense', 'carInsurance', 'tbTest', 'socialSecurityCard', 'badgePhoto', 'certifications', 'nursingLicense', 'bloodborne_certificate'],
    },
    {
        key: 'screening',
        label: 'Screening & Background Check Results',
        types: ['criminal-background-results', 'nc-healthcare-personnel-check', 'resume', 'competency_skills_assessment', 'drug_test_results', 'oig_exclusion', 'reference_check'],
    },
    {
        key: 'tax',
        label: 'Tax Documents',
        types: ['i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed'],
    },
    {
        key: 'employment',
        label: 'Offer Letter & Employment Agreement',
        types: ['offer_letter_generated', 'offer_letter_other', 'job_description', 'independent_contractor_agreement'],
    },
    {
        key: 'signed_forms',
        label: 'Signed Forms & Agreements',
        types: [
            'non_compete', 'non_compete_signed',
            'drug_test_policy', 'drug_test_policy_signed',
            'hepb_status', 'hep_b_declination_signed',
            'criminal_background_check', 'criminal_background_check_signed',
            'new_hire_notification', 'new_hire_notification_signed',
            'pre_employment_orientation', 'orientation_checklist_signed',
            'wotc_disclosure', 'direct_deposit_authorization', 'contractor_agreement', 'fraud_waste_abuse',
        ],
    },
]

const categorizeDocument = (documentType, signableTypeIds) => {
    const match = DOCUMENT_CATEGORIES.find(cat => cat.types.includes(documentType))
    if (match) return match.key
    if (signableTypeIds.includes(documentType)) return 'signed_forms'
    return 'other'
}

export default function AdminCaregiverDetail() {
    const { id } = useParams()
    const navigate = useNavigate()

    const [caregiver, setCaregiver] = useState(null)
    const [documents, setDocuments] = useState([])
    const [progress, setProgress] = useState(null)
    const [timeLog, setTimeLog] = useState(null)
    const [loading, setLoading] = useState(true)
    const [ssn, setSsn] = useState(null)
    const [banking, setBanking] = useState(null)
    const [showSsn, setShowSsn] = useState(false)
    const [showBanking, setShowBanking] = useState(false)
    const [loadingSsn, setLoadingSsn] = useState(false)
    const [loadingBanking, setLoadingBanking] = useState(false)
    const [uploadingDoc, setUploadingDoc] = useState(null)
    const [expirationDialog, setExpirationDialog] = useState(null)
    const [expirationSaving, setExpirationSaving] = useState(false)
    const [expirationError, setExpirationError] = useState(null)
    const [showReauth, setShowReauth] = useState(false)
    const [reauthPassword, setReauthPassword] = useState('')
    const [reauthError, setReauthError] = useState(null)
    const [reauthLoading, setReauthLoading] = useState(false)
    const [reauthTarget, setReauthTarget] = useState(null)
    const [personalInfo, setPersonalInfo] = useState({})
    const [managingProgress, setManagingProgress] = useState(false)
    const [deletingStep, setDeletingStep] = useState(null)
    const [resetting, setResetting] = useState(false)
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
    const [deletePassword, setDeletePassword] = useState('')
    const [deleteError, setDeleteError] = useState(null)
    const [deleteLoading, setDeleteLoading] = useState(false)
    const competency = progress?.form_data?.compentency;
    const [regenerating, setRegenerating] = useState(false);
    const [adminName, setAdminName] = useState('')
    const [signDialogOpen, setSignDialogOpen] = useState(false)
    const [signDocumentId, setSignDocumentId] = useState(null)
    const [i9Section2Completed, setI9Section2Completed] = useState(false)
    const [i9Section2CompletedBy, setI9Section2CompletedBy] = useState(null)
    const [i9Section2CompletedAt, setI9Section2CompletedAt] = useState(null)
    const [resending, setResending] = useState(false);
    const [markingPayroll, setMarkingPayroll] = useState(false);
    const [hasSsn, setHasSsn] = useState(false);
    const [hasBanking, setHasBanking] = useState(false);
    const [adminEmail, setAdminEmail] = useState('');
    const [adminId, setAdminId] = useState('')
    const [editingInfo, setEditingInfo] = useState(false);
    const [infoDraft, setInfoDraft] = useState({})
    const [quizProgress, setQuizProgress] = useState(null);
    const updatedInfoFields = useRef(new Set());
    const [pendingDownloadDoc, setPendingDownloadDoc] = useState(null);
    const [adminPosition, setAdminPosition] = useState('');
    const [showCancelOnboardingConfirm, setShowCancelOnboardingConfirm] = useState(false);
    const [cancelPassword, setCancelPassword] = useState('');
    const [cancelError, setCancelError] = useState(null)
    const [cancelLoading, setCancelLoading] = useState(false)
    const [showResetPasswordConfirm, setShowResetPasswordConfirm] = useState(false)
    const [resetPasswordLoading, setResetPasswordLoading] = useState(false)
    const [resetPasswordResult, setResetPasswordResult] = useState(null)
    const { companyId } = useCompany();
    const [roleSteps, setRoleSteps] = useState([])
    const [signableDocs, setSignableDocs] = useState([])

    useEffect(() => {
        if (!companyId || !caregiver?.role) return

        const fetchSignableDocs = async () => {
            const { data, error } = await supabase
                .from('company_forms')
                .select('form_key, title, visible_to_roles')
                .eq('company_id', companyId)
                .eq('admin_signable', true)

            if (error || !data) {
                setSignableDocs([])
                return
            }

            const docs = data
                .filter(f => !f.visible_to_roles || f.visible_to_roles.includes(caregiver.role))
                .map(f => ({
                    ids: [f.form_key],
                    label: f.title,
                    description: `Sign as the company representative to complete the ${f.title.toLowerCase()}.`,
                    requiresSection2: false,
                }))

            docs.push({
                ids: ['i9_section2'],
                label: 'Form I-9 — Section 2',
                description: 'Complete Section 2 after verifying identity documents in person.',
                requiresSection2: true,
            })

            setSignableDocs(docs)
        }

        fetchSignableDocs()
    }, [companyId, caregiver?.role])

    useEffect(() => {
        if (!companyId || !caregiver?.role) return

        const fetchRoleSteps = async () => {
            const { data, error } = await supabase
                .from('onboarding_steps')
                .select('step_key, step_name, step_order, form_data_key, visible_to_roles')
                .eq('company_id', companyId)
                .contains('visible_to_roles', [caregiver.role])
                .order('step_order')

            if (error || !data) {
                setRoleSteps([])
                return
            }

            const numbered = data.map((step, index) => ({
                id: index + 1,
                stepName: step.step_name,
                stepKey: step.step_key,
                formDataKey: step.form_data_key,
            }))

            setRoleSteps(numbered)
        }

        fetchRoleSteps()
    }, [companyId, caregiver?.role])

    const saveErrorMessage = (error) => {
        if (error.code !== '23505') return 'Could not save the changes. Please try again.'
        if (/email/i.test(error.message)) return 'Another employee already uses this email address.'
        if (/employee_id/i.test(error.message)) return 'Another employee already has this employee ID.'
        return 'These details match another employee, so the changes were not saved.'
    }

    const handleSaveInfo = async () => {
        const { error } = await supabase
            .from('caregivers')
            .update({
                email: infoDraft.email,
                gender: infoDraft.gender,
                employee_id: infoDraft.employee_id || null,
                phone: infoDraft.phone,
                employment_type: infoDraft.employment_type,
                start_date: infoDraft.start_date || null,
                pay_rate: parseFloat(infoDraft.pay_rate),
                companion_pay_rate: infoDraft.companion_pay_rate ? parseFloat(infoDraft.companion_pay_rate) : null,
            })
            .eq('id', id)

        // Stay in edit mode on failure so nothing the admin typed is lost.
        if (error) {
            console.error('Error saving employee info:', error)
            toast.error(saveErrorMessage(error))
            return
        }

        setEditingInfo(false)
        await fetchAll()
        const changedFields = [...updatedInfoFields.current]
        await logAction('updated_employee_info', changedFields)
    }

    const { logAction } = logImportantAction(id, caregiver?.name, true, companyId);


    useEffect(() => {
        if (!companyId) {
            return;
        } 
        fetchAll()
    }, [id, companyId])


    const fetchAll = async () => {
        const [
            { data: caregiverData },
            { data: docsData },
            { data: progressData },
            { data: timeData },
        ] = await Promise.all([
            supabase.from('caregivers').select('*').eq('id', id).eq('company_id', companyId).single(),
            supabase.from('caregiver_documents').select('*').eq('caregiver_id', id).eq('company_id', companyId).order('created_at', { ascending: false }),
            supabase.from('caregiver_progress').select('*, quiz_scores').eq('caregiver_id', id).eq('company_id', companyId).maybeSingle(),
            supabase.from('caregiver_time_logs')
                .select('*')
                .eq('caregiver_id', id)
                .eq('company_id', companyId),
        ])
        const { data: taxData } = await supabase
            .from('caregiver_tax_forms')
            .select('i9_section2_completed_at, i9_section2_completed_by, ssn_encrypted')
            .eq('caregiver_id', id)
            .eq('company_id', companyId)
            .maybeSingle();
        const { data: { session } } = await supabase.auth.getSession()
        if (session) {
            const { data: adminData } = await supabase
                .from('admin_users')
                .select('name, email, id, position')
                .eq('id', session.user.id)
                .single()
            if (adminData) {
                setAdminName(adminData.name);
                setAdminEmail(adminData.email);
                setAdminId(adminData.id);
                setAdminPosition(adminData.position);
            }
        }

        const { data: bankingData } = await supabase
            .from('caregiver_banking')
            .select('id')
            .eq('caregiver_id', id)
            .eq('company_id', companyId)
            .maybeSingle();

        setI9Section2Completed(!!taxData?.i9_section2_completed_at)
        setI9Section2CompletedBy(taxData?.i9_section2_completed_by || null)
        setI9Section2CompletedAt(taxData?.i9_section2_completed_at || null)
        setCaregiver(caregiverData)
        setDocuments(docsData || [])
        setProgress(progressData)
        const personalInfo = progressData?.form_data?.personalInfo || {};
        setPersonalInfo(personalInfo)
        const timeLogs = timeData || []
        setTimeLog(timeLogs.length > 0
            ? {
                active_seconds: timeLogs.reduce((sum, log) => sum + (log.active_seconds || 0), 0),
                session_start: timeLogs.reduce((earliest, log) =>
                    log.session_start && (!earliest || new Date(log.session_start) < new Date(earliest)) ? log.session_start : earliest, null),
                session_end: timeLogs.reduce((latest, log) =>
                    log.session_end && (!latest || new Date(log.session_end) > new Date(latest)) ? log.session_end : latest, null),
            }
            : null)
        setLoading(false)

        setHasSsn(!!taxData?.ssn_encrypted);
        setHasBanking(!!bankingData?.id);
        setQuizProgress(progressData?.quiz_scores || {});
    }

    const handleDownload = async (doc) => {
        const taxDocTypes = ['i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed']
        if (taxDocTypes.includes(doc.document_type)) {
            setReauthTarget('tax')
            setShowReauth(true)
            setPendingDownloadDoc(doc)
            return
        }
        else if (doc.document_type === 'socialSecurityCard') {
            setReauthTarget('socialSecurityCard')
            setShowReauth(true);
            setPendingDownloadDoc(doc);
            return;
        }
        await logAction('viewed_document', { document_type: documentTypeToName[doc.document_type] })
        const generatedPdfTypes = [
            'i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed',
            'drug_test_policy_signed', 'criminal_background_check_signed',
            'new_hire_notification_signed', 'orientation_checklist_signed', 'pre_employment_orientation',
            'non_compete_signed', 'hep_b_declination_signed', 'offer_letter_generated', 'hepb_status',
            'independent_contractor_agreement', "direct_deposit_authorization", 'wotc_disclosure', 
            "reference_check", "job_description", "non_compete", 'contractor_agreement',
            'criminal_background_check', 'drug_test_policy', "new_hire_notification",
            'employee_policy_manual', 'fraud_waste_abuse',
        ]

        const bucket = generatedPdfTypes.includes(doc.document_type)
            ? 'generated-pdfs'
            : 'documents'

        const { data } = await supabase.storage
            .from(bucket)
            .createSignedUrl(doc.file_path, 3600)

        if (data?.signedUrl) {
            window.open(data.signedUrl, '_blank')
        }
    }
    const downloadDoc = async (doc) => {
        await logAction('viewed_document', { document_type: documentTypeToName[doc.document_type] })
        const taxDocTypes = ['i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed'];
        const bucket = taxDocTypes.includes(doc.document_type) ? 'generated-pdfs' : 'documents'
        const { data } = await supabase.storage
            .from(bucket)
            .createSignedUrl(doc.file_path, 3600)
        if (data?.signedUrl) window.open(data.signedUrl, '_blank')
    }
    const documentTypeToName = {
        "tbTest": "TB Test",
        "w4_completed": "W-4",
        "w9_completed": "W-9",
        "i9_completed": "I-9",
        "bloodbornePathogens": "Bloodborne Pathogens Training Certification",
        "bloodborne_certificate": "Bloodborne Pathogens Training Certificate",
        "nursingLicense": "Nursing License",
        "badgePhoto": "Badge Photo",
        "socialSecurityCard": "Social Security Card / Other I-9 Documentation",
        "carInsurance": "Car Insurance",
        "driversLicense": "Driver's License",
        "hep_b_declination_signed": "Hep B Declination/Acknowledgement Form",
        "hepb_status": 'Hep B Declination (Signed)',
        "non_compete_signed": "Non-Compete (Signed)",
        "orientation_checklist_signed": "Orientation Checklist (Signed)",
        "pre_employment_orientation": "Orientation Checklist (Signed)",
        "new_hire_notification_signed": "New Hire Notification (Signed)",
        "new_hire_notification": 'New Hire Notification (Signed)',
        "criminal_background_check_signed": "Criminal Background Check Consent (Signed)",
        "drug_test_policy_signed": "Drug Test Policy (Signed)",
        "drug_test_policy": 'Drug Test Policy (Signed)',
        "offer_letter_other": "Offer Letter",
        "nc4ez_completed": "NC-4EZ",
        "certifications": "Certifications",
        "offer_letter_generated": "Generated Employee Offer Letter",
        "direct_deposit_authorization": 'Direct Deposit Authorization',
        "wotc_disclosure": 'WOTC Disclosure Form',
        "contractor_agreement": "Contractor Agreement",
        "reference_check": 'Reference Check',
        "non_compete": "Non-Compete Agreement",
        "independent_contractor_agreement": 'Independent Contractor Agreement',
        "job_description": "Job Description Form",
        "criminal_background_check": "Criminal Background Check (Signed)",
        "criminal-background-results": "Criminal Background Check Results",
        "nc-healthcare-personnel-check": "NC Health Care Personnel Registry Check",
        'competency_skills_assessment': "Competency Skills Assessment",
        'drug_test_results': 'Drug Test Result',
        'oig_exclusion': 'OIG Exclusion Screening Result',
        'employee_policy_manual': 'Employee Policy Manual (Signed)',
        "fraud_waste_abuse": "Fraud, Waste, & Abuse",
    }

    const handleUpload = async (documentType, file, expirationDate) => {
        setUploadingDoc(documentType)

        const isReferenceCheck = documentType === 'reference_check'
        const tracked = isTrackedDocumentType(documentType)
        const targetType = (tracked && findDocumentByType(documents, documentType)?.document_type) || documentType
        const bucket = isReferenceCheck ? 'generated-pdfs' : 'documents'
        const fileExt = file.name.split('.').pop()
        const sanitizedName = caregiver.name.replace(/[^a-zA-Z0-9]/g, '_')
        const fileName = isReferenceCheck ? 'reference_check.pdf' : `${sanitizedName}_${targetType}.${fileExt}`
        const filePath = isReferenceCheck ? `${companyId}/${id}/reference_check.pdf` : `${companyId}/${id}/${fileName}`

        const { error: uploadError } = await supabase.storage
            .from(bucket)
            .upload(filePath, file, { upsert: true })

        if (!uploadError) {
            await supabase
                .from('caregiver_documents')
                .upsert({
                    caregiver_id: id,
                    document_type: targetType,
                    file_name: fileName,
                    file_path: filePath,
                    file_size: file.size,
                    mime_type: isReferenceCheck ? 'application/pdf' : file.type,
                    company_id: companyId,
                    ...(tracked ? { expiration_date: toExpirationTimestamp(expirationDate) } : {}),
                }, { onConflict: 'caregiver_id, document_type' })
                .eq('company_id', companyId)
            await supabase.from('audit_logs').insert({
                admin_email: adminEmail,
                admin_id: adminId,
                action: 'uploaded_doc_on_behalf',
                caregiver_id: caregiver.id,
                caregiver_name: caregiver.name,
                company_id: companyId,
                metadata: {
                    "document_type": documentTypeToName[targetType],
                    ...(tracked ? { "expiration_date": toDateOnly(expirationDate) } : {}),
                }
            })
            await fetchAll()
        }
        setUploadingDoc(null)
    }

    const closeExpirationDialog = () => {
        setExpirationDialog(null)
        setExpirationError(null)
    }

    const handleExpirationConfirm = async (value) => {
        const dialog = expirationDialog
        if (!dialog) return

        if (dialog.mode === 'replace') {
            closeExpirationDialog()
            await handleUpload(dialog.docType, dialog.file, value)
            return
        }

        setExpirationSaving(true)
        setExpirationError(null)
        const { error } = await supabase
            .from('caregiver_documents')
            .update({ expiration_date: toExpirationTimestamp(value) })
            .eq('id', dialog.doc.id)
            .eq('company_id', companyId)

        if (error) {
            setExpirationError('Could not save the expiration date. Please try again.')
            setExpirationSaving(false)
            return
        }

        await logAction('updated_document_expiration', {
            document_type: documentTypeToName[dialog.doc.document_type],
            expiration_date: value,
        })
        await fetchAll()
        setExpirationSaving(false)
        closeExpirationDialog()
    }

    const handleReauth = async () => {
        setReauthLoading(true)
        setReauthError(null)

        const { data: { session } } = await supabase.auth.getSession()

        const { error } = await supabase.auth.signInWithPassword({
            email: session.user.email,
            password: reauthPassword
        })

        if (error) {
            setReauthError('Incorrect password')
            setReauthLoading(false)
            return
        }

        setShowReauth(false)
        setReauthPassword('')
        setReauthError(null)
        setReauthLoading(false)

        if (reauthTarget === 'ssn') {
            await fetchSsn()
        } else if (reauthTarget === 'banking') {
            await fetchBanking()
        }
        else if (reauthTarget === 'reset') {
            await handleResetProgress();
        }
        else if (reauthTarget === 'tax') {
            await downloadDoc(pendingDownloadDoc);
            setPendingDownloadDoc(null)
        }
        else if (reauthTarget === 'socialSecurityCard') {
            await downloadDoc(pendingDownloadDoc);
            setPendingDownloadDoc(null);
        }
    }
    const fetchSsn = async () => {
        await logAction('viewed_ssn')
        setLoadingSsn(true)
        const { data: { session } } = await supabase.auth.getSession()
        const result = await supabase.functions.invoke('get-ssn', {
            body: { caregiverId: id },
            headers: { Authorization: `Bearer ${session.access_token}` }
        })
        if (result.data) setSsn(result.data)
        setShowSsn(true)
        setLoadingSsn(false)
    }
    const fetchBanking = async () => {
        await logAction('viewed_banking')
        setLoadingBanking(true)
        const { data: { session } } = await supabase.auth.getSession()
        const result = await supabase.functions.invoke('get-banking-info', {
            body: { caregiverId: id },
            headers: { Authorization: `Bearer ${session.access_token}` }
        })
        if (result.data) setBanking(result.data)
        setShowBanking(true)
        setLoadingBanking(false)
    }
    const handleRevealSsn = async () => {
        if (ssn) {
            setShowSsn(prev => !prev)
            return
        }

        setReauthTarget('ssn')
        setShowReauth(true)
    }

    const handleRevealBanking = async () => {
        if (banking) {
            setShowBanking(prev => !prev)
            return
        }
        setReauthTarget('banking')
        setShowReauth(true)
    }

    const handleResendInvite = async () => {
        setResending(true);
        await supabase.functions.invoke('send-invite-email', {
            body: { caregiverId: id }
        })
        setResending(false);
    }

    const handleResendWelcome = async () => {
        setResending(true)
        const { data, error } = await supabase.functions.invoke('admin-import-employees', {
            body: { action: 'resend', caregiverId: id }
        })
        setResending(false)

        if (error || !data?.success) {
            const fallback = 'Could not send the invitation. Please try again.'
            toast.error(error ? await functionError(error, fallback) : data?.error || fallback)
            return
        }
        setCaregiver(prev => ({ ...prev, welcome_email_sent_at: data.welcomeEmailSentAt, link_expires_at: data.linkExpiresAt }))
        toast.success('Invitation sent')
    }

    const handleMarkReadyForPayroll = async () => {
        setMarkingPayroll(true);
        await supabase
            .from('caregivers')
            .update({ ready_for_payroll: true, ready_for_payroll_at: new Date().toISOString() })
            .eq('id', id)
            .eq('company_id', companyId)
        await supabase.functions.invoke('send-ready-for-payroll-notification', {
            body: { caregiverId: id }
        })
        await fetchAll()
        await logAction('marked_ready_for_payroll', { admin_name: adminName })
        setMarkingPayroll(false);
    }

    const openCaregiverView = async () => {
        const link = `${window.location.origin}/onboard/${caregiver.token}?preview=true`
        window.open(link, "popupWindow", "width=1024,height=768")
        await logAction('opened_caregiver_view');
    }

    const handleDeleteStepProgress = async (stepId) => {
        setDeletingStep(stepId)

        const step = roleSteps.find(s => s.id === stepId)
        const stepName = step?.stepName
        const formDataKey = step?.formDataKey

        const updatedCompletedSteps = progress.completed_steps.filter(s => s !== stepId)
        const newActiveStep = stepId;

        let updatedFormData = { ...progress.form_data }
        if (formDataKey) updatedFormData[formDataKey] = {}
        if (stepName === 'New Hire Orientation') {
            await supabase
                .from('caregiver_progress')
                .update({
                    completed_steps: updatedCompletedSteps,
                    active_step: newActiveStep,
                    form_data: updatedFormData,
                    quiz_scores: null,
                    last_saved: new Date().toISOString()
                })
                .eq('caregiver_id', id)
                .eq('company_id', companyId)
        }
        else {
            await supabase
                .from('caregiver_progress')
                .update({
                    completed_steps: updatedCompletedSteps,
                    active_step: newActiveStep,
                    form_data: updatedFormData,
                    last_saved: new Date().toISOString()
                })
                .eq('caregiver_id', id)
                .eq('company_id', companyId)
        }

        await supabase
            .from('caregivers')
            .update({ status: 'in_progress' })
            .eq('id', id)
            .eq('company_id', companyId)
        if (stepName === 'Tax Forms' || stepName === 'Tax Forms (W-9)') {
            await supabase.from('caregiver_tax_forms').delete().eq('caregiver_id', id)
            await supabase
                .from('caregiver_documents')
                .delete()
                .eq('caregiver_id', id)
                .in('document_type', ['i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed'])
                .eq('company_id', companyId)

            const taxFiles = documents
                .filter(d => ['i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed'].includes(d.document_type))
                .map(d => d.file_path)
            if (taxFiles.length > 0) await supabase.storage.from('generated-pdfs').remove(taxFiles)
        }

        if (stepName === 'Upload Documents') {
            const uploadedDocs = documents.filter(d =>
                !['i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed'].includes(d.document_type)
            )
            const filePaths = uploadedDocs.map(d => d.file_path)
            if (filePaths.length > 0) await supabase.storage.from('documents').remove(filePaths)
            await supabase
                .from('caregiver_documents')
                .delete()
                .eq('caregiver_id', id)
                .eq('company_id', companyId)
                .not('document_type', 'in', '("i9_completed","w4_completed","w9_completed","nc4ez_completed")')
        }

        await logAction('removed_step', { "Step Name": stepName })

        await fetchAll()
        setDeletingStep(null)
    }

    const handleResetProgress = async () => {
        setResetting(true)

        await supabase.from('caregiver_progress').delete().eq('caregiver_id', id).eq('company_id', companyId)
        await supabase.from('caregivers').update({ status: 'pending', link_expires_at: new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString() }).eq('id', id).eq('company_id', companyId)
        await supabase.from('caregiver_time_logs').delete().eq('caregiver_id', id).eq('company_id', companyId)
        await supabase.from('caregiver_tax_forms').delete().eq('caregiver_id', id).eq('company_id', companyId)

        const allDocFiles = documents
            .filter(d => !['i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed'].includes(d.document_type))
            .map(d => d.file_path)
        const taxPdfFiles = documents
            .filter(d => ['i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed'].includes(d.document_type))
            .map(d => d.file_path)

        if (allDocFiles.length > 0) await supabase.storage.from('documents').remove(allDocFiles)
        if (taxPdfFiles.length > 0) await supabase.storage.from('generated-pdfs').remove(taxPdfFiles)

        await supabase.from('caregiver_documents').delete().eq('caregiver_id', id).eq('company_id', companyId)

        await logAction('reset_all_progress')

        await fetchAll()
        setResetting(false)
        setManagingProgress(false)
    }

    const handleDelete = async () => {
        setDeleteLoading(true)
        setDeleteError(null)

        const { data: { session } } = await supabase.auth.getSession()
        const { error: authError } = await supabase.auth.signInWithPassword({
            email: session.user.email,
            password: deletePassword
        })

        if (authError) {
            setDeleteError('Incorrect password')
            setDeleteLoading(false)
            return
        }

        const { data: authDeleteData, error: authDeleteError } = await supabase.functions.invoke('admin-delete-caregiver-auth', {
            body: { caregiverId: id }
        })

        if (authDeleteError || !authDeleteData?.success) {
            setDeleteError(authDeleteData?.error || 'Could not delete this employee\'s sign-in account. Please try again.')
            setDeleteLoading(false)
            return
        }

        const docFiles = documents
            .filter(d => !['i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed'].includes(d.document_type))
            .map(d => d.file_path)

        const pdfFiles = documents
            .filter(d => ['i9_completed', 'w4_completed', 'w9_completed', 'nc4ez_completed'].includes(d.document_type))
            .map(d => d.file_path)

        if (docFiles.length > 0) await supabase.storage.from('documents').remove(docFiles)

        await supabase
            .from('caregiver_documents')
            .delete()
            .eq('caregiver_id', id)
            .eq('company_id', companyId)
            .not('document_type', 'in', '("i9_completed","w4_completed","w9_completed","nc4ez_completed")')

        await supabase.from('caregiver_progress').delete().eq('caregiver_id', id).eq('company_id', companyId)
        await supabase.from('caregiver_time_logs').delete().eq('caregiver_id', id).eq('company_id', companyId)
        await supabase.from('caregiver_tax_forms').delete().eq('caregiver_id', id).eq('company_id', companyId)
        await supabase.from('caregiver_banking').delete().eq('caregiver_id', id).eq('company_id', companyId)
        await supabase.from('caregivers').delete().eq('id', id).eq('company_id', companyId)

        await logAction('deleted_employee')

        navigate('/admin/employees')
    }
    const closeResetPasswordDialog = () => {
        setShowResetPasswordConfirm(false)
        setResetPasswordResult(null)
    }

    const handleResetPassword = async () => {
        setResetPasswordLoading(true)
        setResetPasswordResult(null)

        const { data, error } = await supabase.functions.invoke('admin-reset-caregiver-password', {
            body: { caregiverId: id }
        })

        setResetPasswordLoading(false)

        if (error || !data?.success) {
            setResetPasswordResult({ success: false, message: data?.error || 'Could not reset this employee\'s sign-in. Please try again.' })
            return
        }

        if (data.method === 'password_reset_email') {
            setResetPasswordResult({ success: true, message: `We emailed ${caregiver.name} a link to choose a new password.` })
            return
        }

        await fetchAll()
        setResetPasswordResult({
            success: true,
            message: data.emailSent
                ? `${caregiver.name}'s Google sign-in was removed. We emailed them a link to verify their email and sign in with Google again.`
                : `${caregiver.name}'s Google sign-in was removed, but the email could not be sent. Use "Resend invite email" under Onboarding Link Management to send them their link.`,
        })
    }

    const handleCancelOnboarding = async () => {
        setCancelLoading(true)
        setCancelError(null)

        const { data: { session } } = await supabase.auth.getSession()
        const { error: authError } = await supabase.auth.signInWithPassword({
            email: session.user.email,
            password: cancelPassword
        })

        if (authError) {
            setCancelError('Incorrect password')
            setCancelLoading(false)
            return
        }

        await supabase.from('caregivers').update({ status: 'cancelled' }).eq('id', id).eq('company_id', companyId)
        await supabase.from('caregivers').update({ token: null, link_expires_at: null }).eq('id', id).eq('company_id', companyId)
        await logAction('cancelled_onboarding')
        navigate('/admin/employees')
    }
    const activeTime = timeLog
        ? `${Math.floor(timeLog.active_seconds / 3600)}h ${Math.floor((timeLog.active_seconds % 3600) / 60)}m`
        : null

    const orientationPay = timeLog && caregiver
        ? ((timeLog.active_seconds / 3600) * caregiver.pay_rate).toFixed(2)
        : null

    if (loading) {
        return (
            <div className="flex items-center justify-center py-20">
                <p className="text-muted-foreground">Loading...</p>
            </div>
        )
    }

    if (!caregiver) {
        return (
            <div className="flex items-center justify-center py-20">
                <p className="text-muted-foreground">Caregiver not found.</p>
            </div>
        )
    }
    const isNurse = caregiver.role === 'nurse_prn' || caregiver.role === 'nurse_director'
    const isCancelled = caregiver.status === 'cancelled'
    const isImported = caregiver.source === 'imported'
    const uploadableDocs = isNurse
        ? ['driversLicense', 'carInsurance', 'tbTest', 'socialSecurityCard', 'badgePhoto', 'nursingLicense', 'bloodborne_certificate', 'certifications', 'criminal-background-results', 'nc-healthcare-personnel-check', 'resume', 'competency_skills_assessment', 'drug_test_results', 'oig_exclusion', 'reference_check', 'fraud_waste_abuse']
        : ['driversLicense', 'carInsurance', 'tbTest', 'socialSecurityCard', 'badgePhoto', 'bloodborne_certificate', 'certifications', 'criminal-background-results', 'nc-healthcare-personnel-check', 'resume', 'competency_skills_assessment', 'drug_test_results', 'oig_exclusion', 'reference_check', 'fraud_waste_abuse']
    const adminSignableTypes = signableDocs.filter(d => !d.requiresSection2).flatMap(d => d.ids)
    const visibleDocuments = documents.filter(doc => {
        if (doc.document_type === 'w4_completed') {
            return caregiver.role !== 'nurse_prn' && caregiver.role !== 'nurse_director'
        }
        return true;
    })
    const currentTrackedDocIds = new Set(collapseAliasedDocuments(documents).map(d => d.id))
    const documentGroups = [
        ...DOCUMENT_CATEGORIES,
        { key: 'other', label: 'Other Documents' },
    ]
        .map(cat => ({
            ...cat,
            docs: visibleDocuments.filter(d => categorizeDocument(d.document_type, adminSignableTypes) === cat.key),
        }))
        .filter(cat => cat.docs.length > 0)
    const groupedSkills = Object.entries(competency?.checked || {})
        .filter(([_, checked]) => checked)
        .reduce((acc, [key]) => {
            const [category, skill] = key.split('__')
            if (!acc[category]) acc[category] = []
            acc[category].push(skill)
            return acc
        }, {})
    const handleRegenerateLink = async () => {
        setRegenerating(true);
        const newToken = crypto.randomUUID()
        const newExpiry = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString()

        const updates = {
            token: newToken,
            link_expires_at: newExpiry,
        }

        if (caregiver.status === 'cancelled') updates.status = progress ? 'in_progress' : 'pending'

        await supabase
            .from('caregivers')
            .update(updates)
            .eq('id', id)
        await logAction('regenerated_link');
        await supabase.functions.invoke('send-invite-email', {
            body: { caregiverId: id }
        })

        await fetchAll()
        setRegenerating(false);
    }

    function AdminSignDialog({ open, onClose, documentId, caregiver, adminName, adminPosition, adminId, adminEmail, onComplete, logAction }) {
        const doc = signableDocs.find(d => d.ids.includes(documentId))
        const [submitting, setSubmitting] = useState(false)
        const [error, setError] = useState(null)

        const [docType, setDocType] = useState('listA')
        const [i9Form, setI9Form] = useState({
            firstDayOfEmployment: '',
            alternativeProcedure: false,
            additionalInfo: '',
            listADocTitle: '', listAIssuingAuthority: '', listADocNumber: '', listAExpDate: '',
            listADoc2Title: '', listADoc2IssuingAuthority: '', listADoc2Number: '',
            listBDocTitle: '', listBIssuingAuthority: '', listBDocNumber: '', listBExpDate: '',
            listCDocTitle: '', listCIssuingAuthority: '', listCDocNumber: '', listCExpDate: '',
        })

        const setI9 = (key) => (e) => setI9Form(prev => ({ ...prev, [key]: e.target.value }))

        const canSubmit = documentId === 'i9_section2'
            ? i9Form.firstDayOfEmployment && (
                docType === 'listA'
                    ? i9Form.listADocTitle && i9Form.listAIssuingAuthority
                    : i9Form.listBDocTitle && i9Form.listCDocTitle
            )
            : true

        const handleSubmit = async () => {
            setSubmitting(true)
            setError(null)
            try {
                if (documentId === 'i9_section2') {
                    const result = await supabase.functions.invoke('complete-i9-section2', {
                        body: {
                            caregiverId: caregiver.id,
                            section2Data: { ...i9Form, docType },
                            adminName: adminName,
                            adminPosition: adminPosition
                        }
                    })
                    if (result.error) throw new Error(result.error.message)
                    await logAction('completed_i9_section2')
                } else {
                    const result = await supabase.functions.invoke('sign-admin-documents', {
                        body: {
                            caregiverId: caregiver.id,
                            documentType: documentId,
                            adminId: adminId,
                            adminEmail: adminEmail,
                            adminName: adminName,
                            adminPosition: adminPosition,
                        }
                    })
                    if (result.error) throw new Error(result.error.message)
                }
                onComplete()
                onClose()
            } catch (err) {
                setError("There was an error signing, please try again later.")
            }
            setSubmitting(false)
        }

        if (!doc) return null

        return (
            <AlertDialog open={open} onOpenChange={onClose}>
                <AlertDialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <AlertDialogHeader>
                        <AlertDialogTitle>{doc.label}</AlertDialogTitle>
                        <AlertDialogDescription>{doc.description}</AlertDialogDescription>
                    </AlertDialogHeader>

                    <div className="space-y-6 pt-2">
                        {!doc.requiresSection2 && (
                            <div className="bg-muted/30 rounded-lg p-4">
                                <p className="text-sm text-muted-foreground">Signing as:</p>
                                <p className="font-medium">{adminName}</p>
                                <p className="text-xs text-muted-foreground mt-1">
                                    By clicking Sign & Complete, you confirm that you have reviewed this document
                                    and are signing as the company representative.
                                </p>
                            </div>
                        )}

                        {doc.requiresSection2 && (
                            <div className="space-y-6">
                                <div>
                                    <p className="text-sm font-medium mb-2">Document type presented</p>
                                    <div className="flex flex-wrap gap-3">
                                        {[
                                            { value: 'listA', label: 'List A (single document)' },
                                            { value: 'listBC', label: 'List B + List C' },
                                        ].map(opt => (
                                            <button
                                                key={opt.value}
                                                onClick={() => setDocType(opt.value)}
                                                className={`px-4 py-2 rounded-lg border text-sm font-medium transition-colors ${docType === opt.value
                                                    ? 'bg-[var(--primary-color)] text-white border-[#577C09]'
                                                    : 'border-border hover:bg-muted'
                                                    }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {docType === 'listA' ? (
                                    <div className="space-y-3">
                                        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">List A Document</p>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div className="space-y-1.5">
                                                <Label>Document Title <span className="text-red-500">*</span></Label>
                                                <Input value={i9Form.listADocTitle} onChange={setI9('listADocTitle')} placeholder="e.g. U.S. Passport" />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label>Issuing Authority <span className="text-red-500">*</span></Label>
                                                <Input value={i9Form.listAIssuingAuthority} onChange={setI9('listAIssuingAuthority')} placeholder="e.g. U.S. Dept of State" />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label>Document Number</Label>
                                                <Input value={i9Form.listADocNumber} onChange={setI9('listADocNumber')} placeholder="Document number" />
                                            </div>
                                            <div className="space-y-1.5">
                                                <Label>Expiration Date</Label>
                                                <Input value={i9Form.listAExpDate} onChange={setI9('listAExpDate')} placeholder="MM/DD/YYYY" />
                                            </div>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="space-y-4">
                                        <div className="space-y-3">
                                            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">List B Document</p>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <div className="space-y-1.5">
                                                    <Label>Document Title <span className="text-red-500">*</span></Label>
                                                    <Input value={i9Form.listBDocTitle} onChange={setI9('listBDocTitle')} placeholder="e.g. Driver's License" />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label>Issuing Authority</Label>
                                                    <Input value={i9Form.listBIssuingAuthority} onChange={setI9('listBIssuingAuthority')} placeholder="e.g. NC DMV" />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label>Document Number</Label>
                                                    <Input value={i9Form.listBDocNumber} onChange={setI9('listBDocNumber')} placeholder="Document number" />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label>Expiration Date</Label>
                                                    <Input value={i9Form.listBExpDate} onChange={setI9('listBExpDate')} placeholder="MM/DD/YYYY" />
                                                </div>
                                            </div>
                                        </div>
                                        <div className="space-y-3">
                                            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">List C Document</p>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <div className="space-y-1.5">
                                                    <Label>Document Title <span className="text-red-500">*</span></Label>
                                                    <Input value={i9Form.listCDocTitle} onChange={setI9('listCDocTitle')} placeholder="e.g. Social Security Card" />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label>Issuing Authority</Label>
                                                    <Input value={i9Form.listCIssuingAuthority} onChange={setI9('listCIssuingAuthority')} placeholder="e.g. SSA" />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label>Document Number</Label>
                                                    <Input value={i9Form.listCDocNumber} onChange={setI9('listCDocNumber')} placeholder="Document number" />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label>Expiration Date</Label>
                                                    <Input value={i9Form.listCExpDate} onChange={setI9('listCExpDate')} placeholder="N/A if none" />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>First Day of Employment <span className="text-red-500">*</span></Label>
                                        <Input value={i9Form.firstDayOfEmployment} onChange={setI9('firstDayOfEmployment')} placeholder="MM/DD/YYYY" />
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Additional Information</Label>
                                        <Input value={i9Form.additionalInfo} onChange={setI9('additionalInfo')} placeholder="Optional" />
                                    </div>
                                </div>

                                <div className="flex items-center gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setI9Form(prev => ({ ...prev, alternativeProcedure: !prev.alternativeProcedure }))}
                                        className={`w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-colors ${i9Form.alternativeProcedure ? 'bg-[var(--primary-color)] border-[var(--primary-color)]' : 'border-muted-foreground'}`}
                                    >
                                        {i9Form.alternativeProcedure && (
                                            <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                            </svg>
                                        )}
                                    </button>
                                    <label className="text-sm text-muted-foreground">Used an alternative procedure authorized by DHS</label>
                                </div>

                                <div className="bg-muted/30 rounded-lg p-4">
                                    <p className="text-sm text-muted-foreground">Completing as:</p>
                                    <p className="font-medium">{adminName}</p>
                                </div>
                            </div>
                        )}

                        {error && <p className="text-sm text-red-500">{error}</p>}

                        <div className="flex flex-col sm:flex-row gap-3">
                            <Button
                                onClick={handleSubmit}
                                disabled={!canSubmit || submitting}
                                className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white disabled:opacity-50 w-full sm:w-auto"
                            >
                                {submitting
                                    ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Processing...</>
                                    : 'Sign & Complete'
                                }
                            </Button>
                            <Button variant="outline" onClick={onClose} disabled={submitting} className="w-full sm:w-auto">
                                Cancel
                            </Button>
                        </div>
                    </div>
                </AlertDialogContent>
            </AlertDialog>
        )
    }



    return (
        <div>
            <AlertDialog open={showReauth} onOpenChange={setShowReauth}>
                <AlertDialogContent className="max-w-sm">
                    <AlertDialogHeader>
                        <AlertDialogTitle>{reauthTarget === 'reset' ? `Reset ${caregiver?.name}'s progress?` : 'Confirm your identity'}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {reauthTarget === 'reset'
                                ? 'This will clear all completed steps, documents, (excluding tax forms if they are already submitted), and return the caregiver to the beginning of onboarding. Enter your password to confirm.'
                                : 'Enter your password to view sensitive information.'
                            }
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="space-y-4 pt-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="reauth_password">Password</Label>
                            <PasswordInput
                                id="reauth_password"
                                value={reauthPassword}
                                onChange={(e) => setReauthPassword(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleReauth()}
                                placeholder="••••••••"
                                autoFocus
                            />
                        </div>
                        {reauthError && <p className="text-sm text-red-500">{reauthError}</p>}
                        <div className="flex flex-col sm:flex-row gap-3">
                            <Button
                                onClick={handleReauth}
                                disabled={!reauthPassword || reauthLoading}
                                className={`${reauthTarget === 'reset' ? 'bg-red-500 hover:bg-red-600' : 'bg-[var(--primary-color)] hover:bg-[var(--hover-color)]'} text-white disabled:opacity-50 w-full sm:w-auto`}
                            >
                                {reauthLoading ? 'Verifying...' : 'Confirm'}
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setShowReauth(false)
                                    setReauthPassword('')
                                    setReauthError(null)
                                }}
                                className="w-full sm:w-auto"
                            >
                                Cancel
                            </Button>
                        </div>
                    </div>
                </AlertDialogContent>
            </AlertDialog>
            <AlertDialog open={editingInfo} onOpenChange={setEditingInfo}>
                <AlertDialogContent className="max-w-lg">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Edit Personal Information</AlertDialogTitle>
                        <AlertDialogDescription>
                            Update {caregiver?.name}'s personal information.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                        <div className="space-y-1.5">
                            <Label>Email</Label>
                            <Input value={infoDraft.email || ''} onChange={(e) => {
                                setInfoDraft(prev => ({ ...prev, email: e.target.value }))
                                updatedInfoFields.current.add("Employee E-mail Address");
                            }
                            } />
                        </div>
                        <div className="space-y-1.5">
                            <Label>Phone</Label>
                            <Input value={infoDraft.phone || ''} onChange={(e) => {
                                setInfoDraft(prev => ({ ...prev, phone: formatPhone(e.target.value) }))
                                updatedInfoFields.current.add("Employee Phone Number");
                            }} />
                        </div>
                        <div className="space-y-1.5">
                            <Label>Gender</Label>
                            <select
                                value={infoDraft.gender || ''}
                                onChange={(e) => {
                                    setInfoDraft(prev => ({ ...prev, gender: e.target.value }))
                                    updatedInfoFields.current.add("Gender");
                                }}
                                className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-white"
                            >
                                <option value="">Select gender</option>
                                <option value="Male">Male</option>
                                <option value="Female">Female</option>
                                <option value="Non-binary">Non-binary</option>
                                <option value="Prefer not to say">Prefer not to say</option>
                                <option value="Other">Other</option>
                            </select>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Employee ID</Label>
                            <Input value={infoDraft.employee_id || ''} onChange={(e) => {
                                setInfoDraft(prev => ({ ...prev, employee_id: e.target.value }))
                                updatedInfoFields.current.add("Employee ID");
                            }} />
                        </div>
                        <div className="space-y-1.5">
                            <Label>Employment Type</Label>
                            <select
                                value={infoDraft.employment_type || ''}
                                onChange={(e) => {
                                    setInfoDraft(prev => ({ ...prev, employment_type: e.target.value }))
                                    updatedInfoFields.current.add("Employee Employment Type");
                                }}
                                className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-white"
                            >
                                <option value="">Select type</option>
                                <option value="Hourly, Part-Time">Hourly, Part-Time</option>
                                <option value="Hourly, Full-Time">Hourly, Full-Time</option>
                                <option value="Independent Contractor">Independent Contractor</option>
                            </select>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Start Date</Label>
                            <Input type="date" value={infoDraft.start_date || ''} onChange={(e) => {
                                setInfoDraft(prev => ({ ...prev, start_date: e.target.value }))
                                updatedInfoFields.current.add("Employee Start Date");
                            }} />
                        </div>
                        <div className="space-y-1.5">
                            <Label>Pay Rate ($/hr)</Label>
                            <Input type="number" value={infoDraft.pay_rate || ''} onChange={(e) => {
                                setInfoDraft(prev => ({ ...prev, pay_rate: e.target.value }))
                                updatedInfoFields.current.add("Employee Pay Rate");
                            }} />
                        </div>
                        <div className="space-y-1.5">
                            <Label>Companion Pay Rate ($/hr)</Label>
                            <Input type="number" value={infoDraft.companion_pay_rate || ''} onChange={(e) => {
                                setInfoDraft(prev => ({ ...prev, companion_pay_rate: e.target.value }))
                                updatedInfoFields.current.add("Employee Pay Rate");
                            }} placeholder="Optional" />
                        </div>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-3 pt-4">
                        <Button onClick={handleSaveInfo} className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white w-full sm:w-auto">
                            Save Changes
                        </Button>
                        <Button variant="outline" onClick={() => setEditingInfo(false)} className="w-full sm:w-auto">
                            Cancel
                        </Button>
                    </div>
                </AlertDialogContent>
            </AlertDialog>
            <AlertDialog open={showCancelOnboardingConfirm} onOpenChange={setShowCancelOnboardingConfirm}>
                <AlertDialogContent className="max-w-sm">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Cancel {caregiver?.name}'s onboarding?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will cancel {caregiver?.name}'s onboarding process and archive their onboarding data. This will preserve their data for compliance purposes; this will also hide their profile on the employees page.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="space-y-4 pt-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="cancel_password">Enter your password to confirm</Label>
                            <PasswordInput
                                id="cancel_password"
                                value={cancelPassword}
                                onChange={(e) => setCancelPassword(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleCancelOnboarding()}
                                placeholder="••••••••"
                                autoFocus
                            />
                        </div>
                        {cancelError && <p className="text-sm text-red-500">{cancelError}</p>}
                        <div className="flex flex-col sm:flex-row gap-3">
                            <Button
                                onClick={handleCancelOnboarding}
                                disabled={!cancelPassword || cancelLoading}
                                className="bg-red-500 hover:bg-red-600 text-white disabled:opacity-50 w-full sm:w-auto"
                            >
                                {cancelLoading ? 'Archiving...' : 'Cancel Onboarding & Archive Data'}
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setShowCancelOnboardingConfirm(false)
                                    setCancelPassword('')
                                    setCancelError(null)
                                }}
                                className="w-full sm:w-auto"
                            >
                                Cancel
                            </Button>
                        </div>
                    </div>
                </AlertDialogContent>
            </AlertDialog>
            <AlertDialog open={showResetPasswordConfirm} onOpenChange={(open) => !open && closeResetPasswordDialog()}>
                <AlertDialogContent className="max-w-sm">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Reset {caregiver?.name}'s password?</AlertDialogTitle>
                        <AlertDialogDescription>
                            If they sign in with an email and password, we'll email them a link to choose a new password. If they signed in with Google, their Google sign-in will be removed and they'll get a link to verify their email and sign in again.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="space-y-4 pt-2">
                        {resetPasswordResult && (
                            <p className={`text-sm ${resetPasswordResult.success ? 'text-[#577C09]' : 'text-red-500'}`}>
                                {resetPasswordResult.message}
                            </p>
                        )}
                        <div className="flex flex-col sm:flex-row gap-3">
                            {!resetPasswordResult?.success && (
                                <Button
                                    onClick={handleResetPassword}
                                    disabled={resetPasswordLoading}
                                    className="bg-red-500 hover:bg-red-600 text-white disabled:opacity-50 w-full sm:w-auto"
                                >
                                    {resetPasswordLoading ? 'Resetting...' : 'Reset password'}
                                </Button>
                            )}
                            <Button
                                variant="outline"
                                onClick={closeResetPasswordDialog}
                                className="w-full sm:w-auto"
                            >
                                {resetPasswordResult?.success ? 'Done' : 'Cancel'}
                            </Button>
                        </div>
                    </div>
                </AlertDialogContent>
            </AlertDialog>
            <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
                <AlertDialogContent className="max-w-sm">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Delete {caregiver?.name}?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will permanently delete this employee and all of their data including documents, forms, progress and time logs. This cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="space-y-4 pt-2">
                        <div className="space-y-1.5">
                            <Label htmlFor="delete_password">Enter your password to confirm</Label>
                            <PasswordInput
                                id="delete_password"
                                value={deletePassword}
                                onChange={(e) => setDeletePassword(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleDelete()}
                                placeholder="••••••••"
                                autoFocus
                            />
                        </div>
                        {deleteError && <p className="text-sm text-red-500">{deleteError}</p>}
                        <div className="flex flex-col sm:flex-row gap-3">
                            <Button
                                onClick={handleDelete}
                                disabled={!deletePassword || deleteLoading}
                                className="bg-red-500 hover:bg-red-600 text-white disabled:opacity-50 w-full sm:w-auto"
                            >
                                {deleteLoading ? 'Deleting...' : 'Delete Employee'}
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setShowDeleteConfirm(false)
                                    setDeletePassword('')
                                    setDeleteError(null)
                                }}
                                className="w-full sm:w-auto"
                            >
                                Cancel
                            </Button>
                        </div>
                    </div>
                </AlertDialogContent>
            </AlertDialog>
            <AdminSignDialog
                open={signDialogOpen}
                onClose={() => { setSignDialogOpen(false); setSignDocumentId(null) }}
                documentId={signDocumentId}
                caregiver={caregiver}
                adminName={adminName}
                adminPosition={adminPosition}
                adminId={adminId}
                adminEmail={adminEmail}
                onComplete={fetchAll}
                logAction={logAction}
            />
            <button
                onClick={() => navigate('/admin/employees')}
                className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6"
            >
                <ArrowLeft className="w-4 h-4" />
                Back to employees
            </button>

            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-8">
                <div className="flex items-center gap-4 min-w-0">
                    <div className="w-14 h-14 rounded-full bg-[var(--primary-color)] flex items-center justify-center text-white text-lg font-semibold shrink-0">
                        {caregiver.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                    </div>
                    <div className="min-w-0">
                        <h1 className="text-2xl font-bold truncate">{caregiver.name}</h1>
                        <p className="text-muted-foreground truncate">{caregiver.position_title}</p>
                    </div>
                </div>
                <div className='flex flex-row flex-wrap items-center gap-3'>
                    <HowDoesThisWork article="employee-page" />
                    {caregiver.status === 'completed' && (
                        <Button variant="outline" size="sm" onClick={() => navigate(`/admin/broadcast?employee=${caregiver.id}`)}>
                            <Mail className="w-4 h-4 mr-2" />
                            Send message
                        </Button>
                    )}
                    <span className={`text-sm font-medium px-3 py-1.5 rounded-full shrink-0 ${statusColor(caregiver.status, caregiver.source)}`}>
                        {statusLabel(caregiver.status, caregiver.source)}
                    </span>

                </div>


            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="md:col-span-2 space-y-6">

                    <div className="bg-white rounded-xl border border-border p-6">
                        <h2 className="font-semibold mb-4">Personal Information</h2>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                            <div>
                                <p className="text-muted-foreground">Email</p>
                                <p className="font-medium">{caregiver.email}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground">Phone</p>
                                <p className="font-medium">{formatPhone(caregiver.phone) || '—'}</p>
                                <AdminSmsStatus caregiverId={caregiver.id} phone={caregiver.phone} />
                            </div>
                            <div>
                                <p className="text-muted-foreground">Gender</p>
                                <p className="font-medium">{caregiver.gender || '—'}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground">Employment Type</p>
                                <p className="font-medium">{caregiver.employment_type || '—'}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground">Employee ID</p>
                                <p className="font-medium">{caregiver.employee_id || '—'}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground">Start Date</p>
                                <p className="font-medium">
                                    {caregiver.start_date
                                        ? new Date(caregiver.start_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
                                        : '—'}
                                </p>
                            </div>
                            <div>
                                <p className="text-muted-foreground">Pay Rate</p>
                                <p className="font-medium">${formatPayRate(caregiver.pay_rate)}/hr</p>
                            </div>
                            {caregiver.companion_pay_rate && (
                                <div>
                                    <p className="text-muted-foreground">Companion Pay Rate</p>
                                    <p className="font-medium">${formatPayRate(caregiver.companion_pay_rate)}/hr</p>
                                </div>
                            )}
                        </div>
                        <div className='flex justify-end'>
                            <button
                                onClick={() => {
                                    setInfoDraft({
                                        email: caregiver.email,
                                        phone: caregiver.phone || '',
                                        gender: caregiver.gender || '',
                                        employee_id: caregiver.employee_id || '',
                                        employment_type: caregiver.employment_type || '',
                                        start_date: caregiver.start_date || '',
                                        pay_rate: caregiver.pay_rate,
                                        companion_pay_rate: caregiver.companion_pay_rate || '',
                                    })
                                    setEditingInfo(true)
                                }}
                                className="text-md text-[var(--primary-color)] hover:underline"
                            >
                                <Button variant="outline" size="sm">
                                    <Pencil className="h-4 w-4 mr-2" />
                                    Edit
                                </Button>
                            </button>
                        </div>
                    </div>

                    {Object.keys(personalInfo).length > 0 && (
                        <div className="bg-white rounded-xl border border-border p-6">
                            <h2 className="font-semibold mb-4">Personal Information (Caregiver Provided)</h2>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                                <div>
                                    <p className="text-muted-foreground">Full Name</p>
                                    <p className="font-medium">{personalInfo.firstName} {personalInfo.lastName}</p>
                                </div>
                                <div>
                                    <p className="text-muted-foreground">Email</p>
                                    <p className="font-medium">{personalInfo.email || '—'}</p>
                                </div>
                                <div>
                                    <p className="text-muted-foreground">Primary Phone</p>
                                    <p className="font-medium">{formatPhone(personalInfo.primaryPhone) || '—'}</p>
                                </div>
                                <div>
                                    <p className="text-muted-foreground">Secondary Phone</p>
                                    <p className="font-medium">{formatPhone(personalInfo.secondaryPhone || '') || '—'}</p>
                                </div>
                                <div className="sm:col-span-2">
                                    <p className="text-muted-foreground">Address</p>
                                    <p className="font-medium">
                                        {personalInfo.streetAddress} {personalInfo.addressLine2 || ''} <br/> {personalInfo.city}, {personalInfo.state} {personalInfo.zip}
                                    </p>
                                </div>
                            </div>

                            {personalInfo.primaryEmergencyFirstName && (
                                <div className="mt-6">
                                    <h3 className="text-sm font-medium mb-3 pb-2 border-b">Primary Emergency Contact</h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                                        <div>
                                            <p className="text-muted-foreground">Name</p>
                                            <p className="font-medium">{personalInfo.primaryEmergencyFirstName} {personalInfo.primaryEmergencyLastName}</p>
                                        </div>
                                        <div>
                                            <p className="text-muted-foreground">Relationship</p>
                                            <p className="font-medium">{personalInfo.primaryEmergencyRelationship || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-muted-foreground">Primary Phone</p>
                                            <p className="font-medium">{formatPhone(personalInfo.primaryEmergencyPrimaryPhone || '') || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-muted-foreground">Secondary Phone</p>
                                            <p className="font-medium">{formatPhone(personalInfo.primaryEmergencySecondaryPhone || '') || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-muted-foreground">Email</p>
                                            <p className="font-medium">{personalInfo.primaryEmergencyEmail || '—'}</p>
                                        </div>
                                        {personalInfo.primaryEmergencyStreetAddress && (
                                            <div>
                                                <p className="text-muted-foreground">Address</p>
                                                <p className="font-medium">
                                                    {personalInfo.primaryEmergencyStreetAddress} {personalInfo.primaryEmergencyAddressLine2 || ''} <br></br> {personalInfo.primaryEmergencyCity}, {personalInfo.primaryEmergencyState} {personalInfo.primaryEmergencyZip}
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {personalInfo.secondaryEmergencyFirstName && (
                                <div className="mt-6">
                                    <h3 className="text-sm font-medium mb-3 pb-2 border-b">Secondary Emergency Contact</h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                                        <div>
                                            <p className="text-muted-foreground">Name</p>
                                            <p className="font-medium">{personalInfo.secondaryEmergencyFirstName} {personalInfo.secondaryEmergencyLastName}</p>
                                        </div>
                                        <div>
                                            <p className="text-muted-foreground">Relationship</p>
                                            <p className="font-medium">{personalInfo.secondaryEmergencyRelationship || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-muted-foreground">Primary Phone</p>
                                            <p className="font-medium">{formatPhone(personalInfo.secondaryEmergencyPrimaryPhone || '') || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-muted-foreground">Secondary Phone</p>
                                            <p className="font-medium">{formatPhone(personalInfo.secondaryEmergencySecondaryPhone || '') || '—'}</p>
                                        </div>
                                        <div>
                                            <p className="text-muted-foreground">Email</p>
                                            <p className="font-medium">{personalInfo.secondaryEmergencyEmail || '—'}</p>
                                        </div>
                                        {personalInfo.secondaryEmergencyStreetAddress && (
                                            <div>
                                                <p className="text-muted-foreground">Address</p>
                                                <p className="font-medium">
                                                    {personalInfo.secondaryEmergencyStreetAddress} {personalInfo.primaryEmergencyAddressLine2 || ''} <br/> {personalInfo.secondaryEmergencyCity}, {personalInfo.secondaryEmergencyState} {personalInfo.secondaryEmergencyZip}
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {competency && Object.keys(competency.checked || {}).length > 0 && (
                        <div className="bg-white rounded-xl border border-border p-6">
                            <h2 className="font-semibold mb-4">Competency Checklist</h2>

                            {Object.entries(groupedSkills).map(([category, skills]) => (
                                <div key={category} className="mb-4">
                                    <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-2 capitalize">
                                        {category.replace(/_/g, ' ')}
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                        {skills.map(skill => (
                                            <span key={skill} className="text-xs font-medium px-2.5 py-1 rounded-full bg-[var(--secondary-bg)] text-[var(--primary-color)]">
                                                {skill}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ))}

                            {competency.lunch && (
                                <div className="mt-4 mb-4">
                                    <p className="text-xs text-muted-foreground mb-1">Nutritious lunch they would prepare</p>
                                    <p className="text-sm bg-muted/30 rounded-lg px-4 py-3">{competency.lunch}</p>
                                </div>
                            )}
                            {competency.dinner && (
                                <div>
                                    <p className="text-xs text-muted-foreground mb-1">Nutritious dinner they would prepare</p>
                                    <p className="text-sm bg-muted/30 rounded-lg px-4 py-3">{competency.dinner}</p>
                                </div>
                            )}
                        </div>
                    )}

                    <div className="bg-white rounded-xl border border-border p-6 relative">
                        {uploadingDoc && (
                            <div className="absolute inset-0 bg-white/70 rounded-xl flex items-center justify-center z-10">
                                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    Uploading document...
                                </div>
                            </div>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                            <h2 className="font-semibold">Documents</h2>
                            <HowDoesThisWork article="document-expiration" />
                        </div>

                        <ExpirationDateDialog
                            open={Boolean(expirationDialog)}
                            title={expirationDialog?.mode === 'replace'
                                ? `Replace ${docLabel(expirationDialog.docType)}`
                                : `Expiration date: ${docLabel(expirationDialog?.doc?.document_type)}`}
                            description={expirationDialog?.mode === 'replace'
                                ? `Enter the expiration date of the new document for ${caregiver.name} before uploading.`
                                : 'Changing the date updates the status and reminder schedule for this document.'}
                            initialValue={expirationDialog?.mode === 'edit' ? expirationDialog.doc.expiration_date : null}
                            required={EXPIRATION_REQUIRED_TYPES.includes(expirationDialog?.mode === 'replace' ? expirationDialog.docType : expirationDialog?.doc?.document_type)}
                            confirmLabel={expirationDialog?.mode === 'replace' ? 'Upload' : 'Save'}
                            saving={expirationSaving}
                            error={expirationError}
                            onConfirm={handleExpirationConfirm}
                            onClose={closeExpirationDialog}
                        />

                        {documentGroups.length > 0 && (
                            <div className="space-y-5 mb-6">
                                {documentGroups.map(group => (
                                    <div key={group.key}>
                                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                                            {group.label}
                                        </p>
                                        <div className="space-y-2">
                                            {group.docs.map((doc) => (
                                                <div key={doc.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 py-2 px-3 rounded-lg border border-border hover:bg-muted/30 transition-colors">
                                                    <div className="min-w-0">
                                                        <p className="text-sm font-medium">{docLabel(doc.document_type)}</p>
                                                        <p className="text-xs text-muted-foreground truncate">{doc.file_name}</p>
                                                        {doc.expiration_date && (
                                                            <div className="flex flex-wrap items-center gap-2 mt-1">
                                                                <span className="text-xs text-muted-foreground">
                                                                    Expires {formatDateOnly(toDateOnly(doc.expiration_date))}
                                                                </span>
                                                                {currentTrackedDocIds.has(doc.id) && <ExpirationBadge expirationDate={doc.expiration_date} />}
                                                            </div>
                                                        )}
                                                        {adminSignableTypes.includes(doc.document_type) && !doc.admin_signed_at && (
                                                            <span className="inline-block mt-1 max-w-full text-xs font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                                                                Notice: Admin signature required
                                                            </span>
                                                        )}
                                                        {adminSignableTypes.includes(doc.document_type) && doc.admin_signed_at && (
                                                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[var(--secondary-bg)] text-[var(--primary-color)] shrink-0">
                                                                Admin signed
                                                            </span>
                                                        )}
                                                        {doc.document_type === 'i9_completed' && !i9Section2Completed && (
                                                            <span className="inline-block mt-1 max-w-full text-xs font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200">
                                                                Notice: Please use the Sign/Complete feature to complete Section 2.
                                                            </span>
                                                        )}
                                                        {doc.document_type === 'i9_completed' && i9Section2Completed && (
                                                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-[var(--secondary-bg)] text-[var(--primary-color)] shrink-0">
                                                                Section 2 complete
                                                            </span>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-4 shrink-0">
                                                        {isTrackedDocumentType(doc.document_type) && (
                                                            <button
                                                                onClick={() => setExpirationDialog({ mode: 'edit', doc })}
                                                                className="flex items-center gap-1.5 text-xs text-[var(--primary-color)] hover:underline"
                                                            >
                                                                <CalendarClock className="w-3.5 h-3.5" />
                                                                {doc.expiration_date ? 'Edit expiration' : 'Add expiration date'}
                                                            </button>
                                                        )}
                                                        <button
                                                            onClick={() => handleDownload(doc)}
                                                            className="flex items-center gap-1.5 text-xs text-[var(--primary-color)] hover:underline"
                                                        >
                                                            <Eye className="w-3.5 h-3.5" />
                                                            View Document
                                                        </button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div>
                            <p className="text-sm font-medium mb-3">Upload on behalf of employee</p>
                            <div className="space-y-2">
                                {uploadableDocs.map((docType) => {
                                    const existing = findDocumentByType(documents, docType)
                                    return (
                                        <div key={docType} className="flex items-center justify-between gap-3 py-2 px-3 rounded-lg border border-dashed border-border">
                                            <p className="text-sm text-muted-foreground min-w-0 flex-1">{docLabel(docType)}</p>
                                            <label className="cursor-pointer shrink-0">
                                                <input
                                                    type="file"
                                                    accept={docType === 'reference_check' ? '.pdf' : 'image/*,.pdf'}
                                                    className="hidden"
                                                    onChange={(e) => {
                                                        const file = e.target.files[0]
                                                        e.target.value = ''
                                                        if (!file) return
                                                        if (isTrackedDocumentType(docType)) setExpirationDialog({ mode: 'replace', docType, file })
                                                        else handleUpload(docType, file)
                                                    }}
                                                />
                                                {uploadingDoc === docType ? (
                                                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                        Uploading...
                                                    </span>
                                                ) : (
                                                    <span className="flex items-center gap-1.5 text-xs text-[var(--primary-color)] hover:underline">
                                                        <Upload className="w-3.5 h-3.5" />
                                                        {existing ? 'Replace' : 'Upload'}
                                                    </span>
                                                )}
                                            </label>
                                        </div>
                                    )
                                })}
                                {caregiver.role === 'other' && (
                                    <div className="mt-4 pt-4 border-t">
                                        <p className="text-sm font-medium mb-1">Custom Offer Letter</p>
                                        <p className="text-xs text-muted-foreground mb-3">
                                            Upload a custom offer letter for this employee. They will see it in their portal and sign it digitally.
                                        </p>
                                        <div className="flex items-center justify-between gap-3 py-2 px-3 rounded-lg border border-dashed border-border">
                                            <p className="text-sm text-muted-foreground min-w-0 flex-1">Offer Letter (PDF)</p>
                                            <label className="cursor-pointer shrink-0">
                                                <input
                                                    type="file"
                                                    accept=".pdf"
                                                    className="hidden"
                                                    onChange={(e) => {
                                                        const file = e.target.files[0]
                                                        if (file) handleUpload('offer_letter_other', file)
                                                    }}
                                                />
                                                {uploadingDoc === 'offer_letter_other' ? (
                                                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                        Uploading...
                                                    </span>
                                                ) : (
                                                    <span className="flex items-center gap-1.5 text-xs text-[var(--primary-color)] hover:underline">
                                                        <Upload className="w-3.5 h-3.5" />
                                                        {documents.find(d => d.document_type === 'offer_letter_other') ? 'Replace' : 'Upload'}
                                                    </span>
                                                )}
                                            </label>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="bg-white rounded-xl border border-border p-6">
                        <h2 className="font-semibold mb-4">Sign / Complete Documents</h2>
                        <div className="space-y-2">
                            {signableDocs.map(doc => {
                                const isCompleted = doc.ids.includes('i9_section2')
                                    ? i9Section2Completed
                                    : documents.some(d => doc.ids.includes(d.document_type) && d.admin_signed_at)

                                const caregiverDocExists = doc.ids.includes('i9_section2')
                                    ? documents.some(d => d.document_type === 'i9_completed')
                                    : documents.some(d => doc.ids.includes(d.document_type))

                                return (
                                    <div key={doc.ids[0]} className={`flex items-center justify-between py-2 px-3 rounded-lg border border-border ${isCompleted ? 'bg-[var(--secondary-bg)]' : ''}`}>
                                        <div className="flex items-center gap-2 min-w-0">
                                            {isCompleted
                                                ? <CheckCircle className="w-4 h-4 text-[var(--primary-color)] shrink-0" />
                                                : <div className="w-4 h-4 rounded-full border-2 border-muted-foreground shrink-0" />
                                            }
                                            <div className="min-w-0">
                                                <p className={`text-sm font-medium truncate ${isCompleted ? 'text-[var(--primary-color)]' : ''}`}>
                                                    {doc.label}
                                                </p>
                                                {isCompleted && !doc.ids.includes('i9_section2') && (
                                                    <p className="text-xs text-muted-foreground">
                                                        Signed by {documents.find(d => doc.ids.includes(d.document_type))?.admin_signed_by} · {new Date(documents.find(d => doc.ids.includes(d.document_type))?.admin_signed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                                    </p>
                                                )}
                                                {isCompleted && doc.ids.includes('i9_section2') && i9Section2CompletedBy && (
                                                    <p className="text-xs text-muted-foreground">
                                                        Signed by {i9Section2CompletedBy} · {new Date(i9Section2CompletedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        {!isCompleted && caregiverDocExists && (
                                            <button
                                                onClick={() => { setSignDocumentId(doc.ids[0]); setSignDialogOpen(true) }}
                                                className="text-xs text-[var(--primary-color)] hover:underline shrink-0 ml-2"
                                            >
                                                Sign →
                                            </button>
                                        )}
                                        {!caregiverDocExists && (
                                            <span className="text-xs text-muted-foreground shrink-0 ml-2">Awaiting caregiver</span>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    </div>

                    <div className="bg-white rounded-xl border border-border p-6">
                        <h2 className="font-semibold mb-4">Sensitive Information</h2>
                        {!hasSsn && !hasBanking ? (
                            <p className='text-sm text-muted-foreground'>No sensitive information is available for this employee.</p>
                        ) : (

                            <div className="space-y-4">
                                {hasSsn && (
                                    <div className="flex items-center justify-between gap-3 py-3 px-4 rounded-lg bg-muted/30">
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium">Social Security Number</p>
                                            {showSsn && ssn ? (
                                                <p className="text-sm font-mono mt-0.5">{ssn.ssn || '—'}</p>
                                            ) : (
                                                <p className="text-sm text-muted-foreground mt-0.5">••••••••••</p>
                                            )}
                                            {showSsn && ssn?.dob && (
                                                <p className="text-xs text-muted-foreground mt-0.5">DOB: {ssn.dob}</p>
                                            )}
                                            {showSsn && ssn?.ein && (
                                                <p className="text-xs text-muted-foreground mt-0.5">EIN: <span className='font-mono'>{ssn.ein}</span></p>
                                            )}
                                        </div>
                                        <button
                                            onClick={handleRevealSsn}
                                            disabled={loadingSsn}
                                            className="flex items-center gap-1.5 text-xs text-[var(--primary-color)] hover:underline disabled:opacity-50 shrink-0"
                                        >
                                            {loadingSsn ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : showSsn ? (
                                                <><EyeOff className="w-3.5 h-3.5" /> Hide</>
                                            ) : (
                                                <><Eye className="w-3.5 h-3.5" /> Reveal</>
                                            )}
                                        </button>
                                    </div>)}


                                {hasBanking && (<div className="flex items-center justify-between gap-3 py-3 px-4 rounded-lg bg-muted/30">

                                    <div className="min-w-0">

                                        <p className="text-sm font-medium">Direct Deposit</p>
                                        {showBanking && banking ? (
                                            <div className="mt-0.5 space-y-0.5">
                                                <p className="text-sm">{banking.bank_name}</p>
                                                <p className="text-sm font-mono">Routing: {banking.routing_number}</p>
                                                <p className="text-sm font-mono">Account: {banking.account_number}</p>
                                                <p className="text-xs text-muted-foreground capitalize">{banking.account_type}</p>
                                            </div>
                                        ) : (
                                            <p className="text-sm text-muted-foreground mt-0.5">••••••••••</p>
                                        )}
                                    </div>
                                    <button
                                        onClick={handleRevealBanking}
                                        disabled={loadingBanking}
                                        className="flex items-center gap-1.5 text-xs text-[var(--primary-color)] hover:underline disabled:opacity-50 shrink-0"
                                    >
                                        {loadingBanking ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        ) : showBanking ? (
                                            <><EyeOff className="w-3.5 h-3.5" /> Hide</>
                                        ) : (
                                            <><Eye className="w-3.5 h-3.5" /> Reveal</>
                                        )}
                                    </button>

                                </div>)}

                            </div>
                        )}

                    </div>
                    <div className="bg-white rounded-xl border border-border p-6 flex flex-col items-start gap-4">
                        {!isCancelled && caregiver.status !== 'completed' && (
                            <button
                                onClick={() => setShowCancelOnboardingConfirm(true)}
                                className="text-sm text-red-500 hover:text-red-600 hover:underline transition-colors"
                            >
                                Cancel onboarding
                            </button>
                        )}
                        {caregiver.user_id && (
                            <button
                                onClick={() => setShowResetPasswordConfirm(true)}
                                className="text-sm text-red-500 hover:text-red-600 hover:underline transition-colors"
                            >
                                Reset employee password
                            </button>
                        )}
                        <button
                            onClick={() => setShowDeleteConfirm(true)}
                            className="text-sm text-red-500 hover:text-red-600 hover:underline transition-colors"
                        >
                            Delete employee profile
                        </button>
                    </div>

                </div>

                <div className="space-y-6">

                    {isImported ? (
                        <div className="bg-white rounded-xl border border-border p-6">
                            <h2 className="font-semibold mb-4">Invitation</h2>
                            {caregiver.user_id ? (
                                <div className="flex items-center gap-2 text-sm text-[var(--primary-color)]">
                                    <CheckCircle className="w-4 h-4 shrink-0" />
                                    <span>Account created</span>
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    <p className="text-sm text-muted-foreground">
                                        {caregiver.welcome_email_sent_at
                                            ? `Invitation sent ${new Date(caregiver.welcome_email_sent_at).toLocaleDateString('en-US', {
                                                month: 'short', day: 'numeric', year: 'numeric',
                                                hour: '2-digit', minute: '2-digit'
                                            })}. They have not created an account yet.`
                                            : 'No invitation has been sent yet.'}
                                    </p>
                                    {caregiver.link_expires_at && (
                                        <p className={`text-xs ${new Date(caregiver.link_expires_at) < new Date() ? 'text-red-500' : 'text-muted-foreground'}`}>
                                            {new Date(caregiver.link_expires_at) < new Date() ? 'The invitation link expired' : 'The invitation link expires'}{' '}
                                            {new Date(caregiver.link_expires_at).toLocaleDateString('en-US', {
                                                month: 'short', day: 'numeric', year: 'numeric',
                                            })}.
                                            {new Date(caregiver.link_expires_at) < new Date() && ' Send a new invitation.'}
                                        </p>
                                    )}
                                    <button
                                        onClick={handleResendWelcome}
                                        disabled={resending}
                                        className="flex items-center gap-2 text-sm text-[var(--primary-color)] hover:underline disabled:opacity-50"
                                    >
                                        {resending ? (
                                            <><Loader2 className="w-4 h-4 animate-spin" />Sending...</>
                                        ) : (
                                            caregiver.welcome_email_sent_at ? 'Resend invitation' : 'Send invitation'
                                        )}
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : (
                        <>
                            <div className="bg-white rounded-xl border border-border p-6">
                                <h2 className="font-semibold mb-4">Onboarding Link Management</h2>
                                {caregiver.token && new Date(caregiver.link_expires_at) > new Date() ? (
                                    <>
                                        <div className="flex items-start gap-3 flex-col">
                                            <button
                                                onClick={handleResendInvite}
                                                disabled={resending}
                                                className="flex items-center gap-2 text-sm text-[var(--primary-color)] hover:underline disabled:opacity-50"
                                            >
                                                {resending ? (
                                                    <><Loader2 className="w-4 h-4 animate-spin" />Sending...</>
                                                ) : (
                                                    'Resend invite email'
                                                )}
                                            </button>
                                            {caregiver.token && <button
                                                onClick={openCaregiverView}
                                                className='flex items-center gap-2 text-sm text-[var(--primary-color)] hover:underline'>
                                                Open Caregiver View
                                            </button>}
                                        </div>
                                        {caregiver.link_expires_at && (
                                            <p className="text-xs text-muted-foreground mt-2">
                                                Expires {new Date(caregiver.link_expires_at).toLocaleDateString('en-US', {
                                                    month: 'short', day: 'numeric', year: 'numeric',
                                                    hour: '2-digit', minute: '2-digit'
                                                })}
                                            </p>
                                        )}
                                    </>
                                ) : (
                                    <div>
                                        <p className="text-sm text-muted-foreground mb-3">Link expired</p>
                                        <button
                                            onClick={handleRegenerateLink}
                                            className="flex items-center gap-2 text-sm text-[var(--primary-color)] hover:underline"
                                            disabled={regenerating}
                                        >
                                            {regenerating ? (
                                                <>
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                    Regenerating...
                                                </>
                                            ) : (
                                                'Regenerate link'
                                            )}
                                        </button>
                                    </div>
                                )}
                            </div>

                            <div className="bg-white rounded-xl border border-border p-6">
                                <h2 className="font-semibold mb-4">Onboarding Progress</h2>
                                {progress ? (
                                    <div className="space-y-3">
                                        <div>
                                            <p className="text-xs text-muted-foreground">Steps completed</p>
                                            <p className="text-2xl font-bold">{progress.completed_steps?.length || 0}</p>
                                        </div>
                                        {caregiver.status === 'completed' ? (
                                            <div className="flex items-center gap-2 text-[#577C09]">
                                                <CheckCircle className="w-4 h-4" />
                                                <p className="text-sm font-medium">Onboarding complete</p>
                                            </div>
                                        ) : (
                                            <div>
                                                <p className="text-xs text-muted-foreground">Currently on step</p>
                                                <p className="text-sm font-medium">{progress.active_step}</p>
                                            </div>
                                        )}
                                        <div>
                                            <p className="text-xs text-muted-foreground">Last saved</p>
                                            <p className="text-sm font-medium">
                                                {new Date(progress.last_saved).toLocaleDateString('en-US', {
                                                    month: 'short', day: 'numeric', year: 'numeric',
                                                    hour: '2-digit', minute: '2-digit'
                                                })}
                                            </p>
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-sm text-muted-foreground">Not started yet</p>
                                )}
                            </div>
                        </>
                    )}
                    {progress && !isImported && (
                        <div className="bg-white rounded-xl border border-border p-6">
                            <div className="flex items-center justify-between mb-4">
                                <h2 className="font-semibold">Manage Progress</h2>
                                <button
                                    onClick={() => setManagingProgress(prev => !prev)}
                                    className="text-xs text-[var(--primary-color)] hover:underline"
                                >
                                    {managingProgress ? 'Done' : 'Manage'}
                                </button>
                            </div>

                            <div className="space-y-2">
                                {progress.completed_steps?.length > 0 ? (
                                    [...progress.completed_steps].sort((a, b) => a - b).map((stepId, index, arr) => {
                                        const isLatest = index === arr.length
                                        const stepName = roleSteps.find(s => s.id === stepId)?.stepName || `Step ${stepId}`
                                        return (
                                            <div
                                                key={stepId}
                                                className={`flex items-start justify-between gap-2 py-2 px-3 rounded-lg ${isLatest && caregiver.status !== 'completed' ? 'bg-[#577C09] text-white' : 'bg-[#E8F0D0]'}`}
                                            >
                                                <div className="flex items-start gap-2 min-w-0 flex-1">
                                                    <CheckCircle className={`w-4 h-4 shrink-0 mt-0.5 ${isLatest && caregiver.status !== 'completed' ? 'text-white' : 'text-[#577C09]'}`} />
                                                    <p className={`text-sm font-medium min-w-0 flex-1 break-words ${isLatest && caregiver.status !== 'completed' ? 'text-white' : 'text-[#577C09]'}`}>
                                                        Step {stepId} - {stepName}
                                                        {isLatest && caregiver.status !== 'completed' && (
                                                            <span className="text-xs text-white/80 ml-1">current</span>
                                                        )}
                                                    </p>
                                                </div>
                                                {managingProgress && (
                                                    <button
                                                        onClick={() => handleDeleteStepProgress(stepId)}
                                                        disabled={deletingStep === stepId}
                                                        className={`text-xs hover:underline disabled:opacity-50 shrink-0 ${isLatest && caregiver.status !== 'completed' ? 'text-white/80' : 'text-red-500'}`}
                                                    >
                                                        {deletingStep === stepId ? 'Removing...' : 'Remove'}
                                                    </button>
                                                )}
                                            </div>
                                        )
                                    })
                                ) : (
                                    <p className="text-sm text-muted-foreground">No steps completed yet</p>
                                )}
                            </div>


                            {managingProgress && (
                                <div className="mt-4 pt-4 border-t">
                                    <p className="text-xs text-muted-foreground mb-3">
                                        Resetting progress will clear all completed steps, documents, (excluding tax forms if they are already submitted), and return the caregiver to the beginning of onboarding.
                                    </p>
                                    <button
                                        onClick={() => {
                                            setReauthTarget('reset')
                                            setShowReauth(true)
                                        }}
                                        disabled={resetting}
                                        className="w-full py-2 px-4 rounded-lg border border-red-200 text-red-600 text-sm hover:bg-red-50 transition-colors disabled:opacity-50"
                                    >
                                        {resetting ? 'Resetting...' : 'Reset All Progress'}
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {caregiver.status === 'completed' && !isImported && (
                        <div className="bg-white rounded-xl border border-border p-6">
                            <h2 className="font-semibold mb-4">Orientation Time & Pay</h2>
                            {timeLog ? (
                                <div className="space-y-3">
                                    <div>
                                        <p className="text-xs text-muted-foreground">Active time</p>
                                        <p className="text-2xl font-bold">{activeTime}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-muted-foreground">Suggested orientation pay</p>
                                        <p className="text-2xl font-bold text-[var(--primary-color)]">${orientationPay}</p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-muted-foreground">Started</p>
                                        <p className="text-sm font-medium">
                                            {new Date(timeLog.session_start).toLocaleDateString('en-US', {
                                                month: 'short', day: 'numeric', year: 'numeric',
                                                hour: '2-digit', minute: '2-digit'
                                            })}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-muted-foreground">Completed</p>
                                        <p className="text-sm font-medium">
                                            {new Date(timeLog.session_end).toLocaleDateString('en-US', {
                                                month: 'short', day: 'numeric', year: 'numeric',
                                                hour: '2-digit', minute: '2-digit'
                                            })}
                                        </p>
                                    </div>
                                </div>
                            ) : (
                                <p className="text-sm text-muted-foreground">No time logged yet</p>
                            )}
                        </div>
                    )}

                    {caregiver.status === 'completed' && !isImported && (
                        <div className="bg-white rounded-xl border border-border p-6">
                            <h2 className="font-semibold mb-4">Payroll Readiness</h2>
                            {caregiver.ready_for_payroll ? (
                                <div className="flex items-center gap-2 text-sm text-[var(--primary-color)]">
                                    <CheckCircle className="w-4 h-4 shrink-0" />
                                    <span>
                                        Marked ready for payroll
                                        {caregiver.ready_for_payroll_at && ` on ${new Date(caregiver.ready_for_payroll_at).toLocaleDateString('en-US', {
                                            month: 'short', day: 'numeric', year: 'numeric',
                                            hour: '2-digit', minute: '2-digit'
                                        })}`}
                                    </span>
                                </div>
                            ) : (
                                <>
                                    <p className="text-sm text-muted-foreground mb-4">
                                        Once all onboarding paperwork has been reviewed and confirmed complete, mark this new hire ready for payroll. Accounting will be notified automatically.
                                    </p>
                                    <Button
                                        onClick={handleMarkReadyForPayroll}
                                        disabled={markingPayroll}
                                        className="bg-[var(--primary-color)] hover:bg-[var(--hover-color)] text-white disabled:opacity-50"
                                    >
                                        {markingPayroll ? (
                                            <><Loader2 className="w-4 h-4 animate-spin mr-2" />Marking...</>
                                        ) : (
                                            'Mark Ready for Payroll'
                                        )}
                                    </Button>
                                </>
                            )}
                        </div>
                    )}

                    {caregiver.status === 'completed' && (
                        <AdminCaregiverTraining caregiverId={id} companyId={companyId} />
                    )}

                    {!isImported && (
                        <div className="bg-white rounded-xl border border-border p-6">
                            <h2 className="font-semibold mb-4">New Hire Orientation Quiz Results</h2>
                            {quizProgress && quizProgress.length > 0 ? (
                                <div className="space-y-2">
                                    {quizProgress.map((section, index) => (
                                        <div key={index} className="flex items-center justify-between gap-2 py-2 px-3 rounded-lg border border-border">
                                            <div className="flex items-center gap-2 min-w-0">
                                                {section.passedStatus
                                                    ? <CheckCircle className="w-4 h-4 text-[var(--primary-color)] shrink-0" />
                                                    : <div className="w-4 h-4 rounded-full border-2 border-muted-foreground shrink-0" />
                                                }
                                                <p className={`text-sm font-medium truncate ${section.passedStatus ? 'text-[var(--primary-color)]' : 'text-foreground'}`}>
                                                    {section.sectionTitle}
                                                </p>
                                            </div>
                                            <span className={`text-xs font-medium px-2.5 py-1 rounded-full shrink-0 ${section.passedStatus
                                                ? 'bg-[var(--secondary-bg)] text-[var(--primary-color)]'
                                                : 'bg-muted text-muted-foreground'
                                                }`}>
                                                {section.passedStatus ? 'Passed' : 'Not passed'}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-sm text-muted-foreground">No quiz progress recorded yet</p>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}