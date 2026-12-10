# Agent Zenn

Agent Zenn is an Express app that serves the site from `public/`.

## Development

```powershell
npm install
npm run dev
```

The app listens on `http://localhost:3000` by default. Create a local `.env`
file with:

- `DATABASE_URL`: PostgreSQL connection string.
- `JWT_SECRET`: a long, random signing secret.
- `ADMIN_USERNAME`: initial admin login username.
- `ADMIN_PASSWORD`: initial admin login password.
- `GROQ_API_KEY`: Groq API key. `OPENAI_API_KEY` is supported as a legacy alias.
- `RESEND_API_KEY`: Resend API key used for account verification and support emails.
- `RESEND_FROM_EMAIL` (optional): verified sender address for Resend emails.
- `RESEND_SUPPORT_EMAIL` (optional): account-help inbox; defaults to `admin@agentzenn.com`.
- `OPENAI_MODEL` (optional): Groq model name; defaults to `openai/gpt-oss-20b`.
- `PORT` (optional): HTTP port; defaults to `3000`.

The server initializes its database tables before accepting requests. `/admin.html`
requires the dedicated admin username/password configured by `ADMIN_USERNAME`
and `ADMIN_PASSWORD`. The login can be changed from the portal's **Change Login**
button. Creating a client from the admin portal creates a
client account, generates a temporary password, and emails it through Resend.
Admins can upload a PDF, JSON, TXT, or CSV declaration to extract auto, home,
and life policy fields into the declarations editor. Extracted values are
reviewed in the form before they are saved.
