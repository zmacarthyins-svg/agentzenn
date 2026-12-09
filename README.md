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
- `ADMIN_SECRET`: a long, random admin API key.
- `GROQ_API_KEY`: Groq API key. `OPENAI_API_KEY` is supported as a legacy alias.
- `OPENAI_MODEL` (optional): Groq model name; defaults to `openai/gpt-oss-20b`.
- `PORT` (optional): HTTP port; defaults to `3000`.

The server initializes its database tables before accepting requests. `/admin.html`
is intentionally not linked from public navigation and its API routes require
`x-admin-key: ADMIN_SECRET`.
