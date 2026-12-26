export default function LegalLinks({ className = '' }) {
    const link = 'font-medium underline underline-offset-4'
    return (
        <p className={className}>
            <a href="/terms" target="_blank" rel="noopener noreferrer" className={link}>Terms of Service</a>
            <span aria-hidden="true"> · </span>
            <a href="/privacy" target="_blank" rel="noopener noreferrer" className={link}>Privacy Policy</a>
        </p>
    )
}
