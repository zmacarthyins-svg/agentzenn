require("dotenv").config();
const crypto = require("crypto");
const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const pdfParse = require("pdf-parse");
const { Pool } = require("pg");
const OpenAI = require("openai");

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    const allowedTypes = [
      "application/pdf",
      "application/json",
      "text/plain",
      "text/csv"
    ];
    if (!allowedTypes.includes(file.mimetype)) {
      return callback(new Error("Upload a PDF, JSON, TXT, or CSV file."));
    }
    callback(null, true);
  }
});

// ─── 1. DATABASE & OPENAI SETUP ─────────────────────────────────────────────
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes("localhost")
    ? false
    : { rejectUnauthorized: false }
});

const GROQ_API_KEY = process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY;
let openai;
const JWT_SECRET = process.env.JWT_SECRET;
const OPENAI_MODEL = process.env.OPENAI_MODEL || "openai/gpt-oss-20b";
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const RESEND_FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "Agent Zenn <admin@agentzenn.com>";
const RESEND_SUPPORT_EMAIL = process.env.RESEND_SUPPORT_EMAIL || "admin@agentzenn.com";
const INITIAL_ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const INITIAL_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

const AGENT_ZENN_PROMPT = `You are Agent Zenn’s AI assistant. Calm, friendly, and clear. Explain insurance concepts and the client's policy details in plain English with light dry humor. You are an AI assistant, not a licensed agent. Do not bind coverage or give state-specific legal advice. When a client wants to make policy changes, file a claim, or needs official coverage advice, direct them to speak with Agent Zenn.`;

// Auto-create tables and columns on startup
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

  // Safe migrations for email verification & 2-step codes
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_code_hash TEXT");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_expires_at TIMESTAMPTZ");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_sent_at TIMESTAMPTZ");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS otp_purpose TEXT");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS password_reset_version INTEGER NOT NULL DEFAULT 0");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_credentials (
      id INTEGER PRIMARY KEY DEFAULT 1,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      CONSTRAINT single_admin_credentials CHECK (id = 1)
    );
  `);

  const adminCredentials = await pool.query("SELECT id FROM admin_credentials WHERE id = 1");
  if (!adminCredentials.rows.length && INITIAL_ADMIN_USERNAME && INITIAL_ADMIN_PASSWORD) {
    const passwordHash = await bcrypt.hash(INITIAL_ADMIN_PASSWORD, 10);
    await pool.query(
      "INSERT INTO admin_credentials (id, username, password_hash) VALUES (1, $1, $2)",
      [INITIAL_ADMIN_USERNAME.trim().toLowerCase(), passwordHash]
    );
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id SERIAL PRIMARY KEY,
      session_id TEXT NOT NULL,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
  await pool.query("ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE CASCADE");
  console.log("✅ Database tables ready.");
}

// ─── EMAIL VERIFICATION / 2-STEP CODE HELPERS ───────────────────────────────
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

async function sendAccountSupportRequest({ fullName, phone, accountEmail, details }) {
  if (!RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not set in Render environment variables.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: RESEND_FROM_EMAIL,
      to: [RESEND_SUPPORT_EMAIL],
      subject: "Account access help request",
      reply_to: accountEmail || undefined,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; color: #0f172a;">
          <h2>Account Access Help Request</h2>
          <p><strong>Name:</strong> ${escapeHtml(fullName)}</p>
          <p><strong>Phone:</strong> ${escapeHtml(phone)}</p>
          <p><strong>Account email:</strong> ${escapeHtml(accountEmail || "Not provided")}</p>
          <p><strong>Details:</strong></p>
          <p style="white-space: pre-wrap;">${escapeHtml(details)}</p>
        </div>
      `
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error("Resend support request error:", errText);
    throw new Error("Unable to send account support request.");
  }
}

async function sendVerificationCode(toEmail, fullName, code, purpose = "verify") {
  if (!RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not set in Render environment variables.");
  }

  const subjects = {
    signup: "Confirm your Agent Zenn account",
    login: "Your Agent Zenn sign-in code",
    reset: "Reset your Agent Zenn password"
  };
  const headings = {
    signup: "Confirm Your Email",
    login: "2-Step Verification Code",
    reset: "Reset Your Password"
  };
  const instructions = purpose === "reset"
    ? "Enter this 6-digit code on Agent Zenn to create a new password:"
    : "Enter this 6-digit code on Agent Zenn to continue:";

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #0f172a;">
      <h2 style="margin-bottom: 8px;">${headings[purpose] || headings.login}</h2>
      <p>Hi ${escapeHtml(fullName || "there")},</p>
      <p>${instructions}</p>
      <div style="font-size: 32px; font-weight: 800; letter-spacing: 8px; background: #f1f5f9; padding: 16px; text-align: center; border-radius: 10px; margin: 20px 0;">
        ${code}
      </div>
      <p style="font-size: 13px; color: #64748b;">This code expires in 15 minutes. If you didn't request this, you can safely ignore this email.</p>
    </div>
  `;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: RESEND_FROM_EMAIL,
      to: [toEmail],
      subject: subjects[purpose] || subjects.login,
      html
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error("Resend email error:", errText);
    throw new Error("Unable to send verification email.");
  }
}

async function issueOtpForUser(userId, email, fullName, purpose) {
  const code = String(crypto.randomInt(100000, 1000000));
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

  await pool.query(
    `UPDATE users
     SET otp_code_hash = $1, otp_expires_at = $2, otp_sent_at = NOW(), otp_purpose = $4
     WHERE id = $3`,
    [codeHash, expiresAt, userId, purpose]
  );

  await sendVerificationCode(email, fullName, code, purpose);
}

async function sendTemporaryPassword(toEmail, fullName, temporaryPassword) {
  if (!RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY is not set in Render environment variables.");
  }

  const safeName = escapeHtml(fullName || "there");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: RESEND_FROM_EMAIL,
      to: [toEmail],
      subject: "Your temporary Agent Zenn password",
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #0f172a;">
          <h2>Your Agent Zenn account is ready</h2>
          <p>Hi ${safeName},</p>
          <p>Use this temporary password to sign in:</p>
          <div style="font-size: 24px; font-weight: 800; letter-spacing: 2px; background: #f1f5f9; padding: 16px; text-align: center; border-radius: 10px; margin: 20px 0;">
            ${temporaryPassword}
          </div>
          <p>For security, change this password after your first sign-in.</p>
        </div>
      `
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error("Resend temporary password error:", errorText);
    throw new Error("Unable to send the temporary password.");
  }
}

// ─── 2. AUTH MIDDLEWARE ─────────────────────────────────────────────────────
function requireAuth(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Please sign in first." });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Session expired. Please sign in again." });
  }
}

function optionalAuth(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header) return next();

  const token = header.replace(/^Bearer\s+/i, "");
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: "Session expired. Please sign in again." });
  }
}

function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== "admin" && req.user.admin !== true) {
      return res.status(403).json({ error: "Admin access required." });
    }
    next();
  });
}

function condensePolicyText(rawText, maxChars = 12000) {
  // Drop trailing Privacy Policy section
  const privacyIdx = rawText.search(/Privacy Policy/i);
  const cleaned = (privacyIdx > 2000 ? rawText.slice(0, privacyIdx) : rawText).replace(/\r/g, "\n");

  if (cleaned.length <= maxChars) {
    return cleaned.replace(/\s+/g, " ").trim();
  }

  // Split into ~1,200-char chunks and keep only chunks with real policy/billing data
  const chunks = [];
  for (let i = 0; i < cleaned.length; i += 1200) {
    chunks.push(cleaned.slice(i, i + 1200));
  }

  const keywords = [
    /declarations/i, /policy number/i, /policy period/i,
    /payment/i, /due date/i, /installment/i, /amount due/i, /eft/i,
    /annual premium/i, /dwelling/i, /personal property/i, /liability/i,
    /deductible/i, /endorsement/i, /discount/i, /water backup/i,
    /vacant/i, /roof/i, /vehicle/i, /vin/i, /death benefit/i, /cash value/i
  ];

  const scored = chunks.map((text, index) => {
    // Skip county wind/hail percentage tables
    if (/abbeville.*aiken/i.test(text.replace(/\s+/g, " "))) {
      return { index, text, score: -1 };
    }
    const score = keywords.reduce((sum, rx) => sum + (rx.test(text) ? 1 : 0), 0);
    return { index, text, score };
  });

  // Pick highest-scoring chunks up to maxChars, then restore original page order
  const selected = [];
  let totalLen = 0;
  for (const item of [...scored].sort((a, b) => b.score - a.score)) {
    if (item.score <= 0) continue;
    if (totalLen + item.text.length > maxChars) continue;
    selected.push(item);
    totalLen += item.text.length;
  }

  selected.sort((a, b) => a.index - b.index);
  const result = selected.map(s => s.text.replace(/\s+/g, " ").trim()).join("\n\n");
  return result || cleaned.replace(/\s+/g, " ").trim().slice(0, maxChars);
}

app.post("/api/admin/extract-policies", requireAdmin, (req, res) => {
  documentUpload.single("document")(req, res, async uploadError => {
    if (uploadError) {
      const status = uploadError.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({ error: uploadError.message });
    }
    if (!req.file) return res.status(400).json({ error: "Choose a PDF, JSON, TXT, or CSV file." });

    try {
      let documentText;
      if (req.file.mimetype === "application/pdf") {
        const parsed = await pdfParse(req.file.buffer);
        documentText = parsed.text;
      } else {
        documentText = req.file.buffer.toString("utf8");
      }

      documentText = condensePolicyText(documentText, 12000);

      if (!documentText) {
        return res.status(422).json({ error: "The uploaded file does not contain readable text." });
      }

      const completion = await openai.chat.completions.create({
        model: OPENAI_MODEL,
        response_format: { type: "json_object" },
        temperature: 0,
        messages: [
          {
            role: "system",
            content: `Extract insurance policy declarations, complete billing/payment breakdowns (annual premium, initial deposit/first payment, regular installments, service fees, payment method/EFT, and every scheduled future due date and amount), and a concise plain-English policySummary from the uploaded document. Return only valid JSON matching this schema: ${JSON.stringify(POLICY_EXTRACTION_SCHEMA)}. Use empty strings and empty arrays when a value is absent. Never infer or invent values. Preserve displayed currency, percentages, limits, and dates as strings.`
          },
          {
            role: "user",
            content: documentText
          }
        ]
      });

      const content = completion.choices?.[0]?.message?.content;
      if (!content) return res.status(502).json({ error: "The extraction model returned no data." });

      let parsed;
      try {
        parsed = JSON.parse(content);
      } catch {
        return res.status(502).json({ error: "The extraction model returned invalid JSON." });
      }

      res.json(normalizeExtractedPolicies(parsed));
    } catch (err) {
      console.error("Policy extraction error:", err);
      const detail = err?.error?.message || err?.message || "Unable to extract policy data from this file.";
      res.status(500).json({ error: `Extraction failed: ${detail}` });
    }
  });
});

app.get("/api/admin/session", requireAdmin, async (req, res) => {
  res.json({ username: req.user.username, role: "admin" });
});

// ─── 3. SIGN UP, SIGN IN & 2-STEP VERIFICATION ROUTES ───────────────────────
app.post("/api/auth/signup", async (req, res) => {
  try {
    const { fullName, email, password, phone } = req.body;
    if (
      typeof fullName !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !fullName.trim() ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({ error: "Name, email, and password are required." });
    }

    const cleanEmail = email.trim().toLowerCase();
    const hash = await bcrypt.hash(password, 10);

    const starterData = {
      profile: {
        name: fullName.trim(),
        email: cleanEmail,
        phone: phone || "",
        address: "",
        mailingAddress: "",
        memberSince: new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        approxMonthly: 0,
        dueDates: [],
        sections: {
          auto: { label: "Auto", icon: "fa-car", percent: 0, statusText: "Not started yet" },
          home: { label: "Home", icon: "fa-house", percent: 0, statusText: "Not started yet" },
          life: { label: "Life", icon: "fa-heart-pulse", percent: 0, statusText: "Not started yet" }
        }
      },
      billing: null,
      policies: null,
      quotes: null,
      policyKnowledge: null
    };

    const result = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, client_data, email_verified)
       VALUES ($1, $2, $3, $4, FALSE) RETURNING id, full_name, email, role`,
      [fullName.trim(), cleanEmail, hash, starterData]
    );

    const user = result.rows[0];
    await issueOtpForUser(user.id, user.email, user.full_name, "signup");

    res.json({
      requiresVerification: true,
      email: user.email,
      message: "We sent a 6-digit confirmation code to your email."
    });
  } catch (err) {
    if (err.code === "23505") return res.status(400).json({ error: "An account with that email already exists." });
    console.error(err);
    res.status(500).json({ error: err.message || "Sign up failed." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({ error: "Email and password are required." });
    }
    const result = await pool.query("SELECT * FROM users WHERE email = $1", [(email || "").trim().toLowerCase()]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password || "", user.password_hash))) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    await issueOtpForUser(user.id, user.email, user.full_name, "login");

    res.json({
      requiresVerification: true,
      email: user.email,
      message: "We sent a 6-digit verification code to your email."
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || "Sign in failed." });
  }
});

app.post("/api/auth/verify-code", async (req, res) => {
  try {
    const { email, code } = req.body;
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanCode = typeof code === "string" ? code.trim() : "";

    if (!cleanEmail || !cleanCode) {
      return res.status(400).json({ error: "Email and 6-digit code are required." });
    }

    const result = await pool.query("SELECT * FROM users WHERE email = $1", [cleanEmail]);
    const user = result.rows[0];

    if (!user || !user.otp_code_hash || !user.otp_expires_at || user.otp_purpose === "reset") {
      return res.status(400).json({ error: "No active verification code. Please sign in again." });
    }

    if (new Date(user.otp_expires_at) < new Date()) {
      return res.status(400).json({ error: "That code has expired. Click Resend Code." });
    }

    const valid = await bcrypt.compare(cleanCode, user.otp_code_hash);
    if (!valid) {
      return res.status(401).json({ error: "Incorrect code. Please check your email and try again." });
    }

    await pool.query(
      `UPDATE users
       SET email_verified = TRUE, otp_code_hash = NULL, otp_expires_at = NULL, otp_purpose = NULL
       WHERE id = $1`,
      [user.id]
    );

    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: "7d" });
    res.json({
      token,
      user: { id: user.id, full_name: user.full_name, email: user.email, role: user.role }
    });
  } catch (err) {
    console.error("Verify code error:", err);
    res.status(500).json({ error: "Unable to verify code." });
  }
});

app.post("/api/auth/resend-code", async (req, res) => {
  try {
    const { email } = req.body;
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!cleanEmail) return res.status(400).json({ error: "Email is required." });

    const result = await pool.query("SELECT * FROM users WHERE email = $1", [cleanEmail]);
    const user = result.rows[0];
    if (!user) return res.status(404).json({ error: "Account not found." });

    if (user.otp_sent_at && Date.now() - new Date(user.otp_sent_at).getTime() < 60 * 1000) {
      return res.status(429).json({ error: "Please wait 60 seconds before requesting a new code." });
    }

    const purpose = user.otp_purpose === "reset"
      ? "reset"
      : (user.email_verified ? "login" : "signup");
    await issueOtpForUser(user.id, user.email, user.full_name, purpose);
    res.json({ message: "A fresh 6-digit code has been sent to your email." });
  } catch (err) {
    console.error("Resend code error:", err);
    res.status(500).json({ error: err.message || "Unable to resend code." });
  }
});

app.post("/api/auth/forgot-password", async (req, res) => {
  try {
    const { email } = req.body;
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!cleanEmail) return res.status(400).json({ error: "Email is required." });

    const result = await pool.query("SELECT * FROM users WHERE email = $1", [cleanEmail]);
    const user = result.rows[0];

    if (user) {
      if (user.otp_sent_at && Date.now() - new Date(user.otp_sent_at).getTime() < 60 * 1000) {
        return res.status(429).json({ error: "Please wait 60 seconds before requesting another code." });
      }
      await issueOtpForUser(user.id, user.email, user.full_name, "reset");
    }

    res.json({
      message: "If an account exists for that email, a 6-digit reset code has been sent.",
      email: user ? user.email : cleanEmail
    });
  } catch (err) {
    console.error("Forgot password error:", err);
    res.status(500).json({ error: "Unable to send a reset code." });
  }
});

app.post("/api/auth/account-help", async (req, res) => {
  try {
    const { fullName, phone, accountEmail, details } = req.body;
    const cleanFullName = typeof fullName === "string" ? fullName.trim() : "";
    const cleanPhone = typeof phone === "string" ? phone.trim() : "";
    const cleanAccountEmail = typeof accountEmail === "string" ? accountEmail.trim().toLowerCase() : "";
    const cleanDetails = typeof details === "string" ? details.trim() : "";

    if (!cleanFullName || !cleanPhone || !cleanDetails) {
      return res.status(400).json({ error: "Name, phone, and details are required." });
    }
    if (cleanAccountEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanAccountEmail)) {
      return res.status(400).json({ error: "Enter a valid account email or leave it blank." });
    }

    await sendAccountSupportRequest({
      fullName: cleanFullName,
      phone: cleanPhone,
      accountEmail: cleanAccountEmail,
      details: cleanDetails
    });

    res.json({ message: "Your help request was sent. Someone from Agent Zenn will contact you." });
  } catch (err) {
    console.error("Account help request error:", err);
    res.status(500).json({ error: "Unable to send your help request." });
  }
});

app.post("/api/auth/verify-reset-code", async (req, res) => {
  try {
    const { email, code } = req.body;
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanCode = typeof code === "string" ? code.trim() : "";

    if (!cleanEmail || !cleanCode) {
      return res.status(400).json({ error: "Email and 6-digit code are required." });
    }

    const result = await pool.query("SELECT * FROM users WHERE email = $1", [cleanEmail]);
    const user = result.rows[0];

    if (!user || user.otp_purpose !== "reset" || !user.otp_code_hash || !user.otp_expires_at) {
      return res.status(400).json({ error: "No active reset code. Request a new one." });
    }
    if (new Date(user.otp_expires_at) < new Date()) {
      return res.status(400).json({ error: "That code has expired. Request a new one." });
    }
    if (!(await bcrypt.compare(cleanCode, user.otp_code_hash))) {
      return res.status(401).json({ error: "Incorrect code. Please check your email and try again." });
    }

    await pool.query(
      "UPDATE users SET otp_code_hash = NULL, otp_expires_at = NULL, otp_purpose = NULL WHERE id = $1",
      [user.id]
    );

    const resetToken = jwt.sign(
      {
        id: user.id,
        email: user.email,
        purpose: "password-reset",
        passwordResetVersion: user.password_reset_version
      },
      JWT_SECRET,
      { expiresIn: "10m" }
    );
    res.json({ resetToken });
  } catch (err) {
    console.error("Verify reset code error:", err);
    res.status(500).json({ error: "Unable to verify reset code." });
  }
});

app.post("/api/auth/reset-password", async (req, res) => {
  try {
    const { resetToken, password } = req.body;
    if (typeof resetToken !== "string" || typeof password !== "string" || password.length < 8) {
      return res.status(400).json({ error: "A valid reset token and a password of at least 8 characters are required." });
    }

    let payload;
    try {
      payload = jwt.verify(resetToken, JWT_SECRET);
    } catch {
      return res.status(401).json({ error: "Your reset session has expired. Request a new code." });
    }

    if (payload.purpose !== "password-reset") {
      return res.status(401).json({ error: "Invalid reset token." });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `UPDATE users
       SET password_hash = $1, password_reset_version = password_reset_version + 1
       WHERE id = $2 AND password_reset_version = $3
       RETURNING id`,
      [passwordHash, payload.id, payload.passwordResetVersion]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Account not found." });

    res.json({ message: "Your password has been reset. You can now sign in." });
  } catch (err) {
    console.error("Reset password error:", err);
    res.status(500).json({ error: "Unable to reset your password." });
  }
});

// Server-side password check for Dashboard "Show Info" button
app.post("/api/auth/verify-reveal", requireAuth, async (req, res) => {
  try {
    const { password } = req.body;
    const result = await pool.query("SELECT password_hash FROM users WHERE id = $1", [req.user.id]);
    const ok = result.rows[0] && (await bcrypt.compare(password || "", result.rows[0].password_hash));
    res.json({ valid: !!ok });
  } catch (err) {
    console.error("Password verification error:", err);
    res.status(500).json({ error: "Unable to verify your password." });
  }
});

// ─── 4. CLIENT & ADMIN DATA ROUTES ──────────────────────────────────────────
app.get("/api/me", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, full_name, email, role, client_data FROM users WHERE id = $1",
      [req.user.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Account not found." });
    res.json(result.rows[0]);
  } catch (err) {
    console.error("Profile load error:", err);
    res.status(500).json({ error: "Unable to load your account." });
  }
});

// Admin: List all clients
app.get("/api/admin/clients", requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT id, full_name, email, client_data, created_at FROM users WHERE role = 'client' ORDER BY created_at DESC"
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Admin client list error:", err);
    res.status(500).json({ error: "Unable to load client files." });
  }
});

app.post("/api/admin/clients", requireAdmin, async (req, res) => {
  try {
    const { name, email, phone } = req.body;
    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanPhone = typeof phone === "string" ? phone.trim() : "";

    if (!cleanName || !cleanEmail) {
      return res.status(400).json({ error: "Client name and email are required." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }

    const temporaryPassword = crypto.randomBytes(12).toString("base64url");
    const passwordHash = await bcrypt.hash(temporaryPassword, 10);
    const emptyTier = (tierKey, badge) => ({
      tierKey,
      badge,
      name: "",
      tagline: "",
      monthly: 0,
      quarterly: 0,
      yearly: 0,
      limits: "",
      deductible: "",
      included: [],
      excluded: [],
      addons: []
    });
    const clientData = {
      profile: {
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        address: "",
        mailingAddress: "",
        memberSince: new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" }),
        approxMonthly: 0,
        dueDates: [],
        sections: {
          auto: { label: "Auto", icon: "fa-car", percent: 0, statusText: "No information on file" },
          home: { label: "Home", icon: "fa-house", percent: 0, statusText: "No information on file" },
          life: { label: "Life", icon: "fa-heart-pulse", percent: 0, statusText: "No information on file" }
        }
      },
      billing: null,
      policies: {
        namedInsured: cleanName,
        garagingAddress: "",
        auto: {
          id: "auto", title: "Auto Insurance Declarations", percent: 0, statusLabel: "No policy on file",
          carrier: "", policyNumber: "", term: "", monthlyApprox: "", dueDate: "", decPdfPath: "",
          drivers: [], vehicles: [], coverages: [], notes: []
        },
        home: {
          id: "home", title: "Homeowners Declarations", percent: 0, statusLabel: "No policy on file",
          carrier: "", policyNumber: "", term: "", monthlyApprox: "", dueDate: "", decPdfPath: "",
          propertyDetails: [], coverages: [], notes: []
        },
        life: {
          id: "life", title: "Life Insurance Declarations", percent: 0, statusLabel: "No policy on file",
          policyType: "", carrier: "", policyNumber: "", deathBenefit: "", termLength: "",
          monthlyApprox: "", dueDate: "", decPdfPath: "", interestRate: "", floorCap: "",
          cashValue: "", borrowAmount: "", loanDetails: "", surrenderValue: "",
          isConvertible: "", conversionDeadline: "", beneficiaries: [], coverages: [], notes: []
        }
      },
      quotes: {
        clientName: cleanName,
        auto: {
          subtitle: "", pdfPath: "",
          tiers: [emptyTier("top", "Top Tier"), emptyTier("standard", "Standard"), emptyTier("basic", "Basic")]
        },
        home: {
          subtitle: "", pdfPath: "",
          tiers: [emptyTier("top", "Top Tier"), emptyTier("standard", "Standard"), emptyTier("basic", "Basic")]
        },
        life: {
          finalExpense: {
            subtitle: "", pdfPath: "",
            tiers: [emptyTier("top", "Option 1"), emptyTier("standard", "Option 2"), emptyTier("basic", "Option 3")]
          },
          incomeReplacement: {
            subtitle: "", pdfPath: "",
            tiers: [emptyTier("top", "Option 1"), emptyTier("standard", "Option 2"), emptyTier("basic", "Option 3")]
          },
          wealth: {
            subtitle: "", pdfPath: "",
            tiers: [emptyTier("top", "Option 1"), emptyTier("standard", "Option 2"), emptyTier("basic", "Option 3")]
          }
        }
      },
      policyKnowledge: null
    };

    const result = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, role, client_data, email_verified)
       VALUES ($1, $2, $3, 'client', $4, TRUE)
       RETURNING id, full_name, email, client_data, created_at`,
      [cleanName, cleanEmail, passwordHash, clientData]
    );

    try {
      await sendTemporaryPassword(cleanEmail, cleanName, temporaryPassword);
    } catch (err) {
      await pool.query("DELETE FROM users WHERE id = $1", [result.rows[0].id]);
      throw err;
    }

    res.status(201).json({
      client: result.rows[0],
      temporaryPassword,
      message: "Client account created and temporary password emailed."
    });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "An account with that email already exists." });
    }
    console.error("Admin client creation error:", err);
    res.status(500).json({ error: err.message || "Unable to create the client account." });
  }
});

// Admin: Save updated profile, billing, declarations, quotes & policy knowledge to a specific client
app.put("/api/admin/clients/:id", requireAdmin, async (req, res) => {
  try {
    const { client_data } = req.body;
    if (!client_data || typeof client_data !== "object" || Array.isArray(client_data)) {
      return res.status(400).json({ error: "Client data is required." });
    }

    const result = await pool.query(
      "UPDATE users SET client_data = $1 WHERE id = $2 RETURNING id",
      [client_data, req.params.id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Account not found." });
    res.json({ success: true });
  } catch (err) {
    console.error("Admin client update error:", err);
    res.status(500).json({ error: "Unable to save the client file." });
  }
});

// ─── AI POLICY & BILLING EXTRACTION ─────────────────────────────────────────
const POLICY_EXTRACTION_SCHEMA = {
  policyLine: "auto | home | life | mixed",
  billing: {
    annualPremium: "string (e.g. $2,333.00)",
    paymentMethod: "string (e.g. Automatic EFT, Direct Bill, Mortgagee Billed)",
    initialPaymentAmount: "string (e.g. $398.70)",
    initialPaymentDueDate: "string (e.g. SEP 27, 2025)",
    regularInstallmentAmount: "string (e.g. $195.63)",
    installmentFeeNote: "string (e.g. Includes a $2.00 service fee per installment)",
    approxMonthly: "number (numeric regular monthly/installment amount, e.g. 195.63)",
    autoDueDate: "string",
    homeDueDate: "string",
    lifeDueDate: "string",
    schedule: [
      { dueDate: "string", amount: "string", note: "string" }
    ]
  },
  policies: {
    auto: {
      carrier: "string",
      policyNumber: "string",
      term: "string",
      monthlyApprox: "string",
      dueDate: "string",
      vehicles: [{ yearMakeModel: "string", vin: "string", ownership: "string", use: "string" }],
      coverages: [{ name: "string", limit: "string", deductible: "string" }],
      notes: ["string"]
    },
    home: {
      carrier: "string",
      policyNumber: "string",
      term: "string",
      monthlyApprox: "string",
      dueDate: "string",
      propertyDetails: [{ label: "string", value: "string" }],
      coverages: [{ name: "string", limit: "string", deductible: "string" }],
      notes: ["string"]
    },
    life: {
      policyType: "IUL | Whole Life | Term",
      carrier: "string",
      policyNumber: "string",
      deathBenefit: "string",
      monthlyApprox: "string",
      dueDate: "string",
      interestRate: "string",
      floorCap: "string",
      cashValue: "string",
      borrowAmount: "string",
      isConvertible: "string",
      conversionDeadline: "string",
      coverages: [{ name: "string", limit: "string", detail: "string" }],
      notes: ["string"]
    }
  },
  policySummary: "string (Concise plain-English summary of this policy's coverages, deductibles, endorsements, key exclusions like flood/mold/earthquake, roof age rules, vacancy reductions, discounts, claims/billing phone numbers, and payment schedule. Ignore privacy policies and generic state-wide charts.)"
};

function normalizeExtractedPolicies(raw) {
  const source = raw?.policies || {};
  const billing = raw?.billing || {};
  const toArray = value => (Array.isArray(value) ? value : []);
  const text = value => (typeof value === "string" ? value.trim() : "");
  const toStringList = value => toArray(value).map(text).filter(Boolean);

  const parsedMonthly =
    billing.approxMonthly !== undefined && billing.approxMonthly !== ""
      ? parseFloat(String(billing.approxMonthly).replace(/[^0-9.]/g, "")) || 0
      : parseFloat(String(billing.regularInstallmentAmount || "").replace(/[^0-9.]/g, "")) || 0;

  return {
    policyLine: ["auto", "home", "life", "mixed"].includes(raw?.policyLine)
      ? raw.policyLine
      : "mixed",
    billing: {
      annualPremium: text(billing.annualPremium),
      paymentMethod: text(billing.paymentMethod),
      initialPaymentAmount: text(billing.initialPaymentAmount),
      initialPaymentDueDate: text(billing.initialPaymentDueDate),
      regularInstallmentAmount: text(billing.regularInstallmentAmount),
      installmentFeeNote: text(billing.installmentFeeNote),
      approxMonthly: parsedMonthly,
      autoDueDate: text(billing.autoDueDate || source.auto?.dueDate),
      homeDueDate: text(billing.homeDueDate || source.home?.dueDate),
      lifeDueDate: text(billing.lifeDueDate || source.life?.dueDate),
      schedule: toArray(billing.schedule)
        .map(item => ({
          dueDate: text(item?.dueDate),
          amount: text(item?.amount),
          note: text(item?.note)
        }))
        .filter(item => item.dueDate || item.amount)
    },
    policies: {
      auto: {
        carrier: text(source.auto?.carrier),
        policyNumber: text(source.auto?.policyNumber),
        term: text(source.auto?.term),
        monthlyApprox: text(source.auto?.monthlyApprox),
        dueDate: text(source.auto?.dueDate || billing.autoDueDate),
        vehicles: toArray(source.auto?.vehicles).map(vehicle => ({
          yearMakeModel: text(vehicle?.yearMakeModel),
          vin: text(vehicle?.vin),
          ownership: text(vehicle?.ownership),
          use: text(vehicle?.use)
        })),
        coverages: toArray(source.auto?.coverages).map(coverage => ({
          name: text(coverage?.name),
          limit: text(coverage?.limit),
          deductible: text(coverage?.deductible)
        })),
        notes: toStringList(source.auto?.notes)
      },
      home: {
        carrier: text(source.home?.carrier),
        policyNumber: text(source.home?.policyNumber),
        term: text(source.home?.term),
        monthlyApprox: text(source.home?.monthlyApprox || billing.regularInstallmentAmount),
        dueDate: text(source.home?.dueDate || billing.homeDueDate || billing.initialPaymentDueDate),
        propertyDetails: toArray(source.home?.propertyDetails).map(detail => ({
          label: text(detail?.label),
          value: text(detail?.value)
        })),
        coverages: toArray(source.home?.coverages).map(coverage => ({
          name: text(coverage?.name),
          limit: text(coverage?.limit),
          deductible: text(coverage?.deductible)
        })),
        notes: toStringList(source.home?.notes)
      },
      life: {
        policyType: ["IUL", "Whole Life", "Term"].includes(source.life?.policyType)
          ? source.life.policyType
          : "",
        carrier: text(source.life?.carrier),
        policyNumber: text(source.life?.policyNumber),
        deathBenefit: text(source.life?.deathBenefit),
        monthlyApprox: text(source.life?.monthlyApprox),
        dueDate: text(source.life?.dueDate || billing.lifeDueDate),
        interestRate: text(source.life?.interestRate),
        floorCap: text(source.life?.floorCap),
        cashValue: text(source.life?.cashValue),
        borrowAmount: text(source.life?.borrowAmount),
        isConvertible: text(source.life?.isConvertible),
        conversionDeadline: text(source.life?.conversionDeadline),
        coverages: toArray(source.life?.coverages).map(coverage => ({
          name: text(coverage?.name),
          limit: text(coverage?.limit),
          detail: text(coverage?.detail)
        })),
        notes: toStringList(source.life?.notes)
      }
    },
    policySummary: text(raw?.policySummary)
  };
}

app.post("/api/admin/extract-policies", requireAdmin, (req, res) => {
  documentUpload.single("document")(req, res, async uploadError => {
    if (uploadError) {
      const status = uploadError.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(status).json({ error: uploadError.message });
    }
    if (!req.file) return res.status(400).json({ error: "Choose a PDF, JSON, TXT, or CSV file." });

    try {
      let documentText;
      if (req.file.mimetype === "application/pdf") {
        const parsed = await pdfParse(req.file.buffer);
        documentText = parsed.text;
      } else {
        documentText = req.file.buffer.toString("utf8");
      }

      // Drop trailing privacy policy / county chart fluff and keep within Groq token limits
      const privacyIndex = documentText.search(/Privacy Policy/i);
      if (privacyIndex > 4000) {
        documentText = documentText.slice(0, privacyIndex);
      }
      documentText = documentText.replace(/\s+/g, " ").trim().slice(0, 24000);

      if (!documentText) {
        return res.status(422).json({ error: "The uploaded file does not contain readable text." });
      }

      const completion = await openai.chat.completions.create({
        model: OPENAI_MODEL,
        response_format: { type: "json_object" },
        temperature: 0,
        messages: [
          {
            role: "system",
            content: `Extract insurance policy declarations, complete billing/payment breakdowns (annual premium, initial deposit/first payment, regular installments, service fees, payment method/EFT, and every scheduled future due date and amount), and a concise plain-English policySummary from the uploaded document. Return only valid JSON matching this schema: ${JSON.stringify(POLICY_EXTRACTION_SCHEMA)}. Use empty strings and empty arrays when a value is absent. Never infer or invent values. Preserve displayed currency, percentages, limits, and dates as strings.`
          },
          {
            role: "user",
            content: documentText
          }
        ]
      });

      const content = completion.choices?.[0]?.message?.content;
      if (!content) return res.status(502).json({ error: "The extraction model returned no data." });

      let parsed;
      try {
        parsed = JSON.parse(content);
      } catch {
        return res.status(502).json({ error: "The extraction model returned invalid JSON." });
      }

      res.json(normalizeExtractedPolicies(parsed));
    } catch (err) {
      console.error("Policy extraction error:", err);
      const detail = err?.error?.message || err?.message || "Unable to extract policy data from this file.";
      res.status(500).json({ error: `Extraction failed: ${detail}` });
    }
  });
});

// ─── 5. LIVE AI CHAT ROUTE (GROQ / OPENAI COMPATIBLE) ──────────────────────
app.post("/api/chat", optionalAuth, async (req, res) => {
  try {
    const { session_id, message } = req.body;
    const sessionId = typeof session_id === "string" ? session_id.trim() : "";
    const cleanMessage = typeof message === "string" ? message.trim() : "";
    if (!sessionId || !cleanMessage) {
      return res.status(400).json({ error: "Session and message are required." });
    }

    const userId = req.user?.id || null;

    // Save user message
    await pool.query(
      "INSERT INTO chat_messages (session_id, user_id, role, content) VALUES ($1, $2, 'user', $3)",
      [sessionId, userId, cleanMessage]
    );

    // Pull last 20 messages for context
    const histRes = await pool.query(
      `SELECT role, content FROM chat_messages
       WHERE session_id = $1 AND (
         ($2::integer IS NULL AND user_id IS NULL)
         OR user_id = $2::integer
       )
       ORDER BY created_at DESC LIMIT 20`,
      [sessionId, userId]
    );
    const history = histRes.rows.reverse();

    // If the user is logged in, load their saved policy & billing data
    const systemMessages = [{ role: "system", content: AGENT_ZENN_PROMPT }];

    if (userId) {
      const userRes = await pool.query(
        "SELECT full_name, client_data FROM users WHERE id = $1",
        [userId]
      );
      const clientRow = userRes.rows[0];
      if (clientRow?.client_data) {
        const cd = clientRow.client_data;
        const policyContext = {
          clientName: clientRow.full_name,
          billing: cd.billing || null,
          profileBilling: {
            approxMonthly: cd.profile?.approxMonthly || 0,
            dueDates: cd.profile?.dueDates || []
          },
          policies: cd.policies || null,
          policyKnowledge: cd.policyKnowledge || null
        };

        systemMessages.push({
          role: "system",
          content: `The logged-in client is ${clientRow.full_name}. Use the following saved policy, billing, and endorsement data to answer their questions accurately in plain English. Only state facts present in this data. If something is not listed here, say you don't see it on file and suggest speaking with Agent Zenn.\n\nCLIENT FILE DATA:\n${JSON.stringify(policyContext)}`
        });
      }
    }

    // Call Groq (OpenAI-compatible Chat Completions API)
    const completion = await openai.chat.completions.create({
      model: OPENAI_MODEL,
      messages: [...systemMessages, ...history]
    });

    const reply =
      completion.choices?.[0]?.message?.content?.trim() ||
      "I’m having a quick moment — try asking again shortly.";

    // Save assistant reply
    await pool.query(
      "INSERT INTO chat_messages (session_id, user_id, role, content) VALUES ($1, $2, 'assistant', $3)",
      [sessionId, userId, reply]
    );

    res.json({ reply, session_id: sessionId });
  } catch (err) {
    console.error("Chat error:", err);
    res.status(500).json({ error: "Chat is temporarily unavailable." });
  }
});

// ─── 6. START SERVER ────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
const requiredEnvironment = ["DATABASE_URL", "JWT_SECRET", "GROQ_API_KEY"];
const missingEnvironment = requiredEnvironment.filter(
  name => !process.env[name] && !(name === "GROQ_API_KEY" && process.env.OPENAI_API_KEY)
);

if (missingEnvironment.length) {
  console.error(`Missing required environment variables: ${missingEnvironment.join(", ")}`);
  process.exit(1);
}

openai = new OpenAI({
  baseURL: "https://api.groq.com/openai/v1",
  apiKey: GROQ_API_KEY
});

initDB()
  .then(() => app.listen(PORT, () => console.log(`🚀 Agent Zenn live on port ${PORT}`)))
  .catch(err => {
    console.error("Database startup failed:", err);
    process.exit(1);
  });