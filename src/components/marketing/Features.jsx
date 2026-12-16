import { Link2, ListChecks, GraduationCap, ClipboardCheck, Palette, LayoutDashboard, FileSpreadsheet, Upload, Mail } from 'lucide-react'

const TILES = [
    { icon: Link2, tile: 'teal', title: 'Secure onboarding links', body: 'Each employee gets a unique link by email, good for 72 hours. They confirm their email with a 6-digit code, then sign up with a password or Google.' },
    { icon: ListChecks, tile: 'amber', title: 'Guided portal', body: 'A step-by-step checklist shows new hires exactly what is left.' },
    { icon: GraduationCap, tile: 'navy', title: 'Orientation and training', body: 'Orientation slides and scored quizzes during onboarding, then ongoing trainings with due dates and pass or fail tracking.' },
    { icon: ClipboardCheck, tile: 'coral', title: 'Competency checklists', body: 'Employees list the skills they have experience with, and you can filter employees by skill.' },
    { icon: Palette, tile: 'teal', title: 'Your branding and roles', body: 'Each company gets its own logo, colors, forms and steps, and each role sees only the steps that apply to it.' },
    { icon: LayoutDashboard, tile: 'navy', title: 'Progress and time tracking', body: 'See who is stuck, who is done, and how long onboarding takes.' },
    { icon: FileSpreadsheet, tile: 'amber', title: 'Reports', body: 'Download an Excel or CSV roster, a document compliance report or full employee details, without SSNs or banking information.' },
    { icon: Upload, tile: 'coral', title: 'Import existing employees', body: 'Bring in people who are already onboarded from a CSV file. They skip onboarding and get an email to set up their account.' },
    { icon: Mail, tile: 'teal', title: 'Email employees', body: 'Send one message to everyone who has completed onboarding, to a few people, or to one person.' },
]

export default function Features() {
    return (
        <section aria-labelledby="more-heading" className="lr-surface lr-section">
            <div className="lr-container">
                <h2 id="more-heading" className="lr-h2 max-w-2xl">And the details that make it work every day.</h2>
                <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {TILES.map(({ icon: Icon, tile, title, body }) => (
                        <li key={title} className="lr-card lr-lift p-7">
                            <span className={`lr-tile lr-tile-${tile}`}><Icon className="size-6" aria-hidden="true" /></span>
                            <h3 className="lr-h3 mt-5">{title}</h3>
                            <p className="lr-muted mt-2">{body}</p>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    )
}
