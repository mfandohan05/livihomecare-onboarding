# Changelog

## 3.0.0 - 2026-11-30
- Added Training: trainings made of slides (title, text, image, embedded video) and a scored quiz, managed in Studio and by company admins
- Added a My Profile page and a My Training page for employees, with Not Started, In Progress, Passed, Due Soon and Overdue markers
- Admins can mark training complete (or reset it) for an employee from the employee page
- Employees get a prompt to continue to their profile about 30 seconds after finishing onboarding
- Added Reports: admins choose employees and download an Excel (.xlsx) or CSV roster, a document compliance report (expiration dates and days until expiry, most urgent first) or full employee details, without sensitive information such as social security numbers or banking details
- Added employee import: admins can bulk-add already-onboarded employees from a CSV file; imported employees skip onboarding, get the same documents, training and profile features, and are emailed a link to set up their account
- Added billing: company admins subscribe and manage their plan through Stripe from a new Billing page, and admin pages require an active subscription
- Added pricing to the landing page, plus Terms of Service, Privacy Policy and Refund & Cancellation pages
- Employees can sign up and sign in with Google, in addition to email and password
- Employees now verify their identity with an emailed 6-digit code (valid for 5 minutes) before creating an account from their onboarding link
- Employees can reset their own password from a new Forgot Password page
- Admins can reset an employee's password from the employee page: password accounts get a reset email, Google accounts are unlinked and the employee verifies and signs in with Google again
- Employees who belong to more than one company now choose which company to continue with after signing in
- Passwords now must be at least 12 characters and meet security requirements, shown as a checklist while typing
- Added support for the Fraud, Waste, & Abuse document type
- Emails are now sent from the rsonboard.com domain
- Sign-in screens now share one consistent design, and the Help button, error dialog, 404 and public Help pages use the RSOnboard navy
- Pay rates now always show two decimals ($XX.YY) on the employee page, offer letter and emails
- Fixed company colors and logo briefly showing the default before loading on page refresh
- Fixed deleting an employee not removing their sign-in account
- Fixed an employee's status not being set correctly after regenerating their onboarding link
- Fixed saving an employee's profile appearing to succeed when it failed (for example, a duplicate email); an error is now shown
- Fixed the Help page Back link needing extra clicks after choosing a topic
- Fixed training buttons overflowing the page on mobile

## 2.4.1 - 2026-11-05
- Added FAQ & How-To Guides for both admins and employees/caregivers

## 2.4.0 - 2026-10-27
- Added document expiration tracking with color-coded status badges (yellow, orange, red, dark red) on the employee page
- Added a document expiration indicator, filter and sort to the employees list, and a "Documents needing attention" card to the dashboard
- Admins can now set or edit a document's expiration date, and replacing a document asks for its new expiration date
- Added daily email reminders to employees and a digest to company admins when a document is 30, 15 or 7 days from expiring, and every 7 days once expired
- Added a My Documents page where completed employees can upload updated documents; completed employees now land there after signing in

## 2.3.1 - 2026-10-17
- Added new landing page, redesigned login screens
- Fixed bug with address not showing up on offer letter

## 2.3.0 - 2026-09-29
- Added user accounts for employees being onboarded
- Added password reset for employee accounts
- Employee-facing functions (documents, SSN, banking, status, location) now verify the signed-in user owns the record they act on

## 2.2.0 - 2026-09-13
- Fixed bug where birthday was not being properly collected on tax forms step
- Added support for 3 more types of documents attached to RSOnboard Employee Profile
- Fixed bug where bloodborne pathogens certificate being uploaded by the admin was not being properly reflected on the caregiver side
- Added "Ready for Payroll" status for employees where admins can mark employees that are ready to review by payroll
- Added audit logging for "Ready for Payroll" status
- Fixed bug where audit logs were not showing correct names for important actions, only emails
- Added Employee Policy Manual to Forms & Agreements w/scrollspy
- Made it so that tax form values are cleared immediately from HTML after submissions- Fixed bug where bloodborne pathogens certificate being uploaded by the admin was not being properly reflected on the caregiver side
- Added "Ready for Payroll" status for employees where admins can mark employees that are ready to review by payroll
- Added audit logging for "Ready for Payroll" status
- Fixed bug where audit logs were not showing correct names for important actions, only emails

- Made it so that tax form values are cleared immediately from HTML after submissions

## 2.1.0 - 2026-08-19
- Added studio mode (admin builder/manager)
- Added error output to UI
- Routed caregiver/admin data via Supabase edge functions


## 2.0.0 - 2026-07-26
- MAJOR UPDATE: support for multiple companies added (admin & caregiver side)
- Updated login screen with new app logo & color scheme
- Added address autocomplete for address fields in caregiver view
- Added disclaimer about caregiver map
- Fixed bug where expiration dates were not required for documents
- Revamped form signing feature to use fillable fields
- Added loading UI to upload documents screen
- Added support for uploading resume to employee data
- Fixed issues with time log counting
- Made admin screens responsive
- Added autofill for personal information and tax form screens
- Added multi-company support for email functions


## 1.2.7 - 2026-07-05
- Added support for uploading criminal background check results, as well as NC Health Care Personnel Registry Check
- Fixed bug causing completion email to not be sent
- Fixed bug causing overcounting time


## 1.2.6 - 2026-06-27
- Fixed bug where completion email was not being sent to admin team
- Fixed bug where on mobile UI, exp date field was too large


## 1.2.5 - 2026-06-26
- Added gender marker to employee personal information
- Added employee ID field to employee personal information
- Updated dropdowns in New Employee dialog to use Select component
- Removed some unused state
- Added ability to cancel onboarding for employees (this will remove the employee from view, but preserve all data)
- Fixed bug where reattempting quiz after failure would push results twice
- Added cancelled onboarding count to dashboard
- Removed time tracking for bloodborne pathogens popup
- Added logging to audit logs for when caregivers/employees complete a step
- Added field to support storing expiration dates for caregiver documents in the database


## 1.2.4 - 2026-06-14
- Fixed bug where start date on table appeared one day behind
- Fixed bug where start date on offer letter would appear one day behind
- Added reauthentication requirement when viewing Social Security Card / Other I-9 Supporting Documentation


## 1.2.3 - 2026-06-13
- Added password verification before accessing tax documents
- Added support for dynamically adding EIN to W-4 documents
- Added notice to remind admin to use Sign/Complete Documents feature for I-9
- Added position of admin to I-9 field
- Reorganized ordering of steps
- Added new step, "How to Use SurePayroll"


## 1.2.2 - 2026-06-13

- Fixed bug causing the offer letter for caregivers/nurses to be generated too early
- Fixed bug with active time counter not incrementing when progress was reset


## 1.2.1 - 2026-06-10

- Removed part about onboarding time being recorded on welcome screen
- Fixed bug where start date on detail screen appeared to be a day behind


## 1.2.0 - 2026-06-04

- Added new documents to Forms & Agreements page
- Added support for viewing offer letter/direct deposit authorization form
- Added new quiz progress tracker
- Added support for uploading Bloodborne Pathogens Certificate on admin side
- Fixed handling of sensitive information display


## 1.1.1 - 2026-05-30

- Fixed bug where audit logs show timestamps in incorrect time zone


## 1.1.0 - 2026-05-29

- Added support for editing employee information post-creation
- Fixed issue where W-4 would show up as an option for admins to download when not applicable
- Fixed bug with time zones on documents (moved everything to Eastern Time)
- Fixed wording on confirmation dialog
- Fixed date filtering on admin logs page
- Added more slides/questions to New Hire Orientation Page
- Fixed bug where resetting all progress for an employee would not add an expiry date


## 1.0.0 - 2026-05-27

- Initial production release