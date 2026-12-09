require("dotenv").config();
const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Pool } = require("pg");
const OpenAI = require("openai");

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

// ─── 1. DATABASE & OPENAI SETUP ─────────────────────────────────────────────
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes("localhost")
    ? false
    : { rejectUnauthorized: false }
});

const openai = new OpenAI({
  baseURL: "https://api.groq.com/openai/v1",
  apiKey: process.env.OPENAI_API_KEY || "missing-key"
});
const JWT_SECRET = process.env.JWT_SECRET || "change-this-in-render";
const ADMIN_SECRET = process.env.ADMIN_SECRET || "agentzenn-admin-key";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "openai/gpt-oss-20b";

const AGENT_ZENN_PROMPT = `You are Agent Zenn’s AI assistant. Calm, friendly, clear. Explain insurance concepts in plain English with light dry humor. You are not licensed. Do not give binding or state-specific legal advice. When unsure, ask a clarifying question and suggest speaking with a licensed agent.`;

// Auto-create tables on startup
async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'client',
      client_data JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id SERIAL PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
  console.log("✅ Database tables ready.");
}

// ─── 2. AUTH MIDDLEWARE ─────────────────────────────────────────────────────
function requireAuth(req, res, next) {
  const token = (req.headers.authorization || "").replace("Bearer ", "");
  if (!token) return res.status(401).json({ error: "Please sign in first." });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Session expired. Please sign in again." });
  }
}

function requireAdmin(req, res, next) {
  const key = req.headers["x-admin-key"];
  if (key !== ADMIN_SECRET) return res.status(403).json({ error: "Admin access required." });
  next();
}

// ─── 3. SIGN UP & SIGN IN ROUTES ────────────────────────────────────────────
app.post("/api/auth/signup", async (req, res) => {
  try {
    const { fullName, email, password, phone } = req.body;
    if (!fullName || !email || !password) {
      return res.status(400).json({ error: "Name, email, and password are required." });
    }

    const cleanEmail = email.trim().toLowerCase();
    const hash = await bcrypt.hash(password, 10);

    // Starter client file structure matching dashboard.html, details.html, quotes.html
    const starterData = {
      profile: {
        name: fullName.trim(),
        email: cleanEmail,
        phone: phone || "",
        address: "Not on file yet",
        mailingAddress: "Same as Physical Address",
        memberSince: new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        approxMonthly: 0,
        dueDates: [],
        sections: {
          auto: { label: "Auto", icon: "fa-car", percent: 0, statusText: "Not started yet" },
          home: { label: "Home", icon: "fa-house", percent: 0, statusText: "Not started yet" },
          life: { label: "Life", icon: "fa-heart-pulse", percent: 0, statusText: "Not started yet" }
        }
      },
      policies: null,
      quotes: null
    };

    const result = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, client_data)
       VALUES ($1, $2, $3, $4) RETURNING id, full_name, email, role`,
      [fullName.trim(), cleanEmail, hash, starterData]
    );

    const user = result.rows[0];
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: "7d" });
    res.json({ token, user });
  } catch (err) {
    if (err.code === "23505") return res.status(400).json({ error: "An account with that email already exists." });
    console.error(err);
    res.status(500).json({ error: "Sign up failed." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await pool.query("SELECT * FROM users WHERE email = $1", [(email || "").trim().toLowerCase()]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password || "", user.password_hash))) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: "7d" });
    res.json({ token, user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Sign in failed." });
  }
});

// Server-side password check for Dashboard "Show Info" button
app.post("/api/auth/verify-reveal", requireAuth, async (req, res) => {
  const { password } = req.body;
  const result = await pool.query("SELECT password_hash FROM users WHERE id = $1", [req.user.id]);
  const ok = result.rows[0] && (await bcrypt.compare(password || "", result.rows[0].password_hash));
  res.json({ valid: !!ok });
});

// ─── 4. CLIENT & ADMIN DATA ROUTES ──────────────────────────────────────────
app.get("/api/me", requireAuth, async (req, res) => {
  const result = await pool.query("SELECT id, full_name, email, client_data FROM users WHERE id = $1", [req.user.id]);
  if (!result.rows[0]) return res.status(404).json({ error: "Account not found." });
  res.json(result.rows[0]);
});

// Admin: List all clients
app.get("/api/admin/clients", requireAdmin, async (req, res) => {
  const result = await pool.query("SELECT id, full_name, email, client_data, created_at FROM users ORDER BY created_at DESC");
  res.json(result.rows);
});

// Admin: Save updated profile, declarations & quotes to a specific client
app.put("/api/admin/clients/:id", requireAdmin, async (req, res) => {
  const { client_data } = req.body;
  await pool.query("UPDATE users SET client_data = $1 WHERE id = $2", [client_data, req.params.id]);
  res.json({ success: true });
});

// ─── 5. LIVE AI CHAT ROUTE (GROQ / OPENAI COMPATIBLE) ──────────────────────
app.post("/api/chat", async (req, res) => {
  try {
    const { session_id, message } = req.body;
    if (!session_id || !message?.trim()) {
      return res.status(400).json({ error: "Session and message are required." });
    }

    // Save user message
    await pool.query(
      "INSERT INTO chat_messages (session_id, role, content) VALUES ($1, 'user', $2)",
      [session_id, message.trim()]
    );

    // Pull last 20 messages for context
    const histRes = await pool.query(
      `SELECT role, content FROM chat_messages
       WHERE session_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [session_id]
    );
    const history = histRes.rows.reverse();

    // Call Groq (OpenAI-compatible Chat Completions API)
    const completion = await openai.chat.completions.create({
      model: OPENAI_MODEL,
      messages: [
        { role: "system", content: AGENT_ZENN_PROMPT },
        ...history
      ]
    });

    const reply =
      completion.choices?.[0]?.message?.content?.trim() ||
      "I’m having a quick moment — try asking again shortly.";

    // Save assistant reply
    await pool.query(
      "INSERT INTO chat_messages (session_id, role, content) VALUES ($1, 'assistant', $2)",
      [session_id, reply]
    );

    res.json({ reply, session_id });
  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({ error: "Chat is temporarily unavailable." });
  }
});

// ─── 6. START SERVER ────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Agent Zenn live on port ${PORT}`));
initDB().catch(err => {
  console.error("Database startup error. Static pages are available, but account and chat features require PostgreSQL:", err);
});