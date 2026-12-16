# Hartnell Mailer

Hartnell Mailer is a Next.js application for creating and sending internal email communications through Amazon Simple Email Service (AWS SES).

The application currently supports:

- Rich-text email composition with formatting tools
- A live email preview while composing
- Pre-created and user-saved email templates
- Manual recipients and saved mailing lists
- CSV, XLSX, and XLS recipient-file imports
- A dashboard showing sent-email history, saved templates, and mailing lists
- Batched sending for larger recipient groups
- Pause and resume controls for multi-batch sends
- Box-backed storage for user templates, mailing lists, and Google Calendar connections
- Duo Generic OIDC login through server-side authentication routes
- Google Calendar event creation and attendee invitations

## Requirements

- Node.js 20 or newer
- npm
- An AWS account with Amazon SES enabled
- An SES-verified sender address

During local development, the application interface can be opened without AWS credentials. Sending an email requires valid AWS credentials and a verified SES sender address.

## Local setup

1. Clone the repository and move into the project directory:

   ```bash
   git clone <repository-url>
   cd hartnell_mailer
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Create `.env.local` in the project root. It should be next to `package.json` and must not be committed:

   ```env
   AWS_REGION=us-west-2
   SES_FROM_ADDRESS=verified-sender@example.edu
   SES_TEMPLATE_NAME=HartnellMailerPersonalized
   DUO_ISSUER=https://your-duo-issuer.example/oidc/your-app-id
   DUO_CLIENT_ID=your-duo-client-id
   DUO_CLIENT_SECRET=your-duo-client-secret
   DUO_REDIRECT_URI=http://localhost:3000/api/auth/callback
   DUO_SCOPE=openid profile email
   GOOGLE_CLIENT_ID=your-google-oauth-client-id
   GOOGLE_CLIENT_SECRET=your-google-oauth-client-secret
   GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/google/callback
   BOX_CLIENT_ID=your-box-client-id
   BOX_CLIENT_SECRET=your-box-client-secret
   BOX_ENTERPRISE_ID=your-box-enterprise-id
   BOX_ROOT_FOLDER_ID=your-box-root-folder-id
   ```

   The AWS SDK uses its normal credential-provider chain. The redirect URI must exactly match the port where the local Next.js server is running and must also be registered in Duo. Box credentials are server-only and must not be exposed to browser code. In deployed environments, `BOX_CLIENT_SECRET` can be loaded from AWS Secrets Manager when `SECRETS_MANAGER_PREFIX` is configured.

4. Start the development server:

   ```bash
   npm run dev
   ```

5. Open the local URL printed by Next.js, such as [http://localhost:3000](http://localhost:3000).

## Available commands

```bash
npm run dev       # Start the local development server
npm run build     # Create a production build
npm run start     # Start the production build
npm run lint      # Run ESLint
npm run test:e2e  # Run Chromium, Firefox, and WebKit browser tests
```

## Using the application

### Compose an email

1. Open the Compose view.
2. Choose **Start from scratch** or select a built-in or saved template.
3. Enter a subject and message.
4. Use the rich-text editor to format the message with options such as:
   - Bold, italic, underline, and strikethrough
   - Bulleted and numbered lists
   - Text alignment
   - Links that open in a new tab
   - Text highlighting
   - Font-size controls
   - Headings and other text styles
   - Undo and redo
5. Add recipients manually or choose a saved mailing list.
6. Review the live preview on the right side of the compose screen.
7. Select **Send Email**.

The preview updates as the subject, recipients, and message change. The editor stores the message as HTML so that formatting can be sent through SES.

### Pause and resume a send

Large sends are divided into batches of up to 50 recipients. While a send is
running, the compose footer displays progress as **Sending batch x/y**. Select
**Pause sending** to stop before the next batch. The batch already in progress
is allowed to finish so the application does not interrupt an active SES
request. The paused status shows how many recipients were sent and how many
remain; select **Resume sending** to continue with the remaining recipients.

This control is for the current compose session, so the page should remain
open while a send is paused or resumed.

### Create a Google Calendar event

The compose page includes a Google Calendar panel. After the user selects
**Connect Google Calendar**, Google OAuth requests the
`https://www.googleapis.com/auth/calendar.events` permission. Once connected,
the user can create an event from the currently loaded recipient list. The
Calendar API is called with `sendUpdates=all`, so Google sends the invitations
immediately.

Create a Google Cloud OAuth client of type **Web application**, enable the
Google Calendar API, and register the exact callback URL for the environment:

```text
http://localhost:3000/api/auth/google/callback
```

The deployed callback URL must also be registered in Google Cloud. The client
secret is read server-side through the existing `getSecret` helper, so it can
come from `.env.local` for development or AWS Secrets Manager when
`SECRETS_MANAGER_PREFIX` is configured. Google tokens are encrypted with the
application session key and stored in the signed-in user's Box folder; they are
never placed in browser `localStorage` or exposed to client JavaScript.

### Send personalized email with recipient names

The rich-text editor includes a **Recipient name** menu for inserting these SES template variables:

- `{{first_name}}`
- `{{last_name}}`
- `{{full_name}}`

To use personalization, upload a recipient file with a header row. The importer recognizes `email`, `first_name`, `last_name`, and `name`-style columns. For example:

```csv
email,first_name,last_name
student1@example.edu,Jordan,Lee
student2@example.edu,Casey,Garcia
```

When a message contains one of these variables, the send route creates or updates the AWS SES template named by `SES_TEMPLATE_NAME` and sends the message with `SendBulkTemplatedEmailCommand`. The template is managed through the existing AWS SDK integration; no additional application server is required.

This prototype supports names from uploaded and saved mailing lists. Predefined faculty, staff, and student groups still need to be connected to real institutional data before they can provide personalized names.

### Use and save templates

Built-in templates are loaded from [`lib/emails/test.html`](lib/emails/test.html) through `/api/email-templates`.

To save a template:

1. Create or edit a message.
2. Select **Save as template**.
3. Enter a template name.
4. Save it.

User-created templates are stored in the signed-in user's Box folder. Built-in templates are not stored there and cannot be deleted from the interface. Only templates created by the user can be deleted.

### Import and save a mailing list

The mailing-list importer accepts:

- `.csv`
- `.xlsx`
- `.xls`

The importer scans the file for email-address-shaped values and removes duplicate addresses. The file does not currently require a specific column name; it extracts matching email addresses from the file contents.

To create a mailing list:

1. Open the recipient section.
2. Choose the upload option.
3. Select a CSV or spreadsheet file.
4. Review the number of addresses found.
5. Give the list a name and save it.

Saved lists are available for later messages and are stored in the signed-in user's Box folder.

### Dashboard

The dashboard summarizes information stored for the signed-in user:

- Successful email sends and recipient totals
- Saved templates
- Saved mailing lists and their recipient counts

Templates and mailing lists are stored in Box and are available across browsers for the same signed-in user. Sent-email history remains browser-local in the current prototype.

## Box storage

Box provides server-side storage for user-created templates, saved mailing
lists, and Google Calendar connections. The application uses Box's Client
Credentials Grant through the server-only Box client in
[`lib/box/client.ts`](lib/box/client.ts).

Each signed-in user gets a folder under `BOX_ROOT_FOLDER_ID`. The folder is
associated with the Duo subject and user email and contains these JSON files:

```text
<BOX_ROOT_FOLDER_ID>/<user email>/
  templates.json
  recipient-lists.json
  google-calendar-connection.json
```

The Box service credentials never reach the browser. Locally, provide the Box
variables in `.env.local`; in a deployed environment, keep the secret in AWS
Secrets Manager instead of committing it to the repository.

## Browser storage

The current prototype keeps only sent-email history in browser storage:

| Key | Contents |
| --- | --- |
| `hartnell-mailer-sent-emails` | Successful-send history shown on the dashboard |

To clear local sent-email test data, open the browser developer console and run:

```js
localStorage.removeItem("hartnell-mailer-sent-emails");
```

Refreshing the page after clearing the key will update the interface. This
does not delete templates or mailing lists from Box.

## API routes

### `GET /api/email-templates`

Returns the built-in templates and the signed-in user's saved templates,
including the template loaded from `lib/emails/test.html`.

### `POST /api/email-templates`

Validates and saves a user-created template in the signed-in user's Box folder.

### `DELETE /api/email-templates/:id`

Deletes a user-created template from that user's Box-backed collection. Built-in
templates cannot be deleted.

### `GET /api/recipient-lists`

Returns the signed-in user's saved mailing lists from Box.

### `POST /api/recipient-lists`

Validates and saves a mailing list, including recipient names when available, in
the signed-in user's Box folder.

### `DELETE /api/recipient-lists/:id`

Deletes a saved mailing list from that user's Box-backed collection.

### `POST /api/send-email`

Sends an email through AWS SES. The request body contains:

```json
{
  "content": "<p>Email content</p>",
  "subject": "Example subject",
  "to": ["recipient@example.edu"],
  "cc": [],
  "bcc": [],
  "personalizedRecipients": [
    {
      "email": "student@example.edu",
      "firstName": "Jordan",
      "lastName": "Lee"
    }
  ],
  "personalizedDestination": "bcc"
}
```

The current route requires an authenticated Duo session, as well as `content`, `subject`, and at least one recipient. It returns `401 Unauthorized` when no authenticated session is present. `personalizedRecipients` is optional; when provided, the route manages the configured SES template and sends one personalized destination per recipient.

### Authentication routes

| Route | Purpose |
| --- | --- |
| `GET /api/auth/login` | Starts the Duo Authorization Code + PKCE flow. |
| `GET /api/auth/callback` | Validates Duo's callback and creates the application session. |
| `GET /api/auth/session` | Returns safe information about the current signed-in user. |
| `POST /api/auth/logout` | Removes the current application session. |

Google Calendar routes:

| Route | Purpose |
| --- | --- |
| `GET /api/auth/google/login` | Starts Google Authorization Code + PKCE. |
| `GET /api/auth/google/callback` | Exchanges the Google code and stores the encrypted connection for the Duo user. |
| `GET /api/auth/google/status` | Reports whether the current Duo user has connected Google Calendar. |
| `POST /api/calendar/events` | Creates a primary-calendar event and sends attendee invitations. |

Unauthenticated users start on the root landing page with a **Log in with Duo** button. After logout, the root landing page displays a confirmation message. The mailing tool is shown only after an authenticated session is confirmed.

## Project structure

```text
app/
  api/
    auth/                   Duo login, callback, session, and logout routes
    calendar/               Google Calendar event route
    email-schedules/        EventBridge Scheduler management routes
    email-templates/        Template API route
    recipient-lists/        Box-backed mailing-list routes
    send-email/             AWS SES send route
  page.tsx                 Main client-side application page
  globals.css              Global styles

components/
  ComposeForm.tsx          Email composition workflow
  Dashboard.tsx            User dashboard
  EmailPreview.tsx         Live email preview
  Header.tsx               Application header and navigation
  MessageEditor.tsx        Rich-text email editor
  TemplateChooser.tsx      Blank and template starting choices
  recipients/              Manual and uploaded recipient controls
  types.ts                 Shared TypeScript types

lib/
  box/                      Server-only Box client and per-user storage
  emails/test.html         Built-in test email template
  googleCalendar/           Google OAuth token storage and Calendar helpers
  parseRecipientFile.ts    CSV/XLS/XLSX email extraction
  recipientLists.ts        Predefined recipient-group definitions
  storageKeys.ts           Browser-storage key constants

lib/auth/
  config.ts                Duo OIDC discovery and environment configuration
  session.ts               Server-side sessions and OIDC transactions
```

## Duo OIDC authentication

The application uses [`openid-client`](https://github.com/panva/openid-client) on the server with Duo's Generic OIDC integration. The browser is redirected to Duo when the user selects **Log in with Duo**. After successful authentication, the callback route stores the Duo tokens in a server-side session and gives the browser an `HttpOnly` session cookie.

The browser does not receive or store the Duo access or refresh tokens. The current prototype stores sessions in the Next.js process memory, which is appropriate for local testing. A shared session store such as Redis is required before deploying multiple application instances or relying on sessions across restarts.

The Duo administrator must register the exact local callback URL, for example:

```text
http://localhost:3000/api/auth/callback
```

Use the port printed by `npm run dev`. Production should use the deployed HTTPS callback URL instead.

## Testing checklist

### Interface testing

- Start the app with `npm run dev`.
- Confirm that the compose screen loads.
- Confirm that the preview changes when the subject or message changes.
- Test rich-text formatting and verify the formatting appears in the preview.
- Choose the built-in template and confirm that its content loads.
- Save a template, refresh the page, and confirm that it remains available.
- Delete the saved template and confirm that the built-in template remains.
- Upload a CSV with several email addresses and save the resulting list.
- Refresh the page and confirm that the mailing list appears on the dashboard.
- Select **Log in with Duo** and confirm that Duo redirects back to the callback URL.
- Confirm that the header shows the signed-in user and a logout button.
- Confirm that sending an email while signed out returns an authentication error.
- Sign in again and confirm that the send request is allowed to reach AWS SES.
- Send a test message only after configuring SES and verifying the sender and recipient addresses.

### Browser and end-to-end testing

Playwright is configured for Chromium, Firefox, and WebKit (Safari-compatible
engine) in [`playwright.config.ts`](playwright.config.ts). Run the full browser
suite with:

```bash
npm run test:e2e
```

To run the stop/resume coverage by itself:

```bash
npx playwright test tests/browser/send-control.spec.ts
```

The stop/resume test mocks authentication, templates, schedules, and the send
API, so it does not send real email or require AWS credentials. It verifies
that the first batch can finish, pausing prevents the next batch from starting,
and resuming sends only the remaining batches.

## Security notes

- Never commit `.env.local`, AWS access keys, Duo client secrets, session secrets, or OAuth tokens.
- Keep server-only environment variables out of client components.
- Authentication is enforced in API routes, not only in the user interface.
- The current server-side session store is in-memory and must be replaced with a shared store before production deployment.
- State-changing routes such as email sending should receive CSRF protection and additional authorization rules before production use.
- Sent-email history is still browser-local in the current prototype; it is not a shared audit log.
- Personalized sending uses a user-scoped SES template name to reduce collisions between concurrent users. Production operations should still monitor template lifecycle and SES limits.
