# Agent Zenn

Agent Zenn is an Express app that serves the site from `public/`.

## Development

```powershell
npm install
npm run dev
```

The app listens on `http://localhost:3000` by default. Static pages load without
a database; account and chat features require `DATABASE_URL` in a local `.env`
file with a PostgreSQL connection string. The server initializes its database
tables at startup. Set `OPENAI_API_KEY` to enable AI chat responses.
