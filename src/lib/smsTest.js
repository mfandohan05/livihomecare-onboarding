import { callStudioFunction } from '@/lib/studio'

export const SCENARIO_LABELS = {
    success: 'Delivered successfully',
    invalid_number: 'Invalid phone number',
    opted_out: 'Recipient opted out (STOP)',
    carrier_failure: 'Carrier delivery failure',
    unreachable: 'Number cannot receive texts',
}

export const SMS_TEST_ENABLED = import.meta.env.DEV

export function loadSmsTestConfig() {
    return callStudioFunction('sms-test', { action: 'config' })
}

export function sendTestSms({ to, message, scenario, forceMock }) {
    return callStudioFunction('sms-test', { action: 'send', to, message, scenario, forceMock })
}

export function getTestSmsStatus({ sid, forceMock }) {
    return callStudioFunction('sms-test', { action: 'status', sid, forceMock })
}

export function startTestVerification({ to, forceMock }) {
    return callStudioFunction('sms-test', { action: 'verify-start', to, forceMock })
}

export function checkTestVerification({ to, code, forceMock }) {
    return callStudioFunction('sms-test', { action: 'verify-check', to, code, forceMock })
}

export async function smsTestErrorMessage(error) {
    try {
        const body = await error.context.json()
        if (body?.error) return body.error
    } catch {
        return error?.message || 'Request failed.'
    }
    return error?.message || 'Request failed.'
}
