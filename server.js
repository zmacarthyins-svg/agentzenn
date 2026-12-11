const express = require("express");
const multer = require("multer");
const path = require("path");
const OpenAI = require("openai");

const app = express();
const upload = multer({ storage: multer.memoryStorage() });
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

app.use(express.static(path.join(__dirname, "public")));

const tabSchemas = {
  home: `Return a JSON object with these exact keys (use "" if not found, booleans for discounts):
  { "carrier": "", "policyNumber": "", "propertyType": "", "address": "", "dwellingLimit": "", "deductible": "", "annualPremium": "", "burglarAlarm": false, "smartHome": false }`,

  auto: `Return a JSON object with these exact keys (use "" if not found):
  { "carrier": "", "policyNumber": "", "garagingZip": "", "totalPremium": "", "vehicle": "", "vin": "", "rideshare": "", "driverName": "", "violationType": "", "fault": "", "priorCarrier": "" }`,

  life: `Return a JSON object with these exact keys (use "" if not found; policyType must be "Term", "Universal Life / IUL", or "Whole Life"):
  { "policyType": "", "carrier": "", "policyNumber": "", "deathBenefit": "", "premiumOutlay": "", "termLength": "", "cashValue": "" }`
};

app.post("/api/extract/:tab", upload.single("file"), async (req, res) => {
  try {
    const tab = req.params.tab;
    if (!tabSchemas[tab]) return res.status(400).json({ error: "Invalid tab." });
    if (!req.file) return res.status(400).json({ error: "No file uploaded." });

    const base64Pdf = req.file.buffer.toString("base64");

    const response = await openai.responses.create({
      model: process.env.OPENAI_MODEL || "gpt-4o",
      text: { format: { type: "json_object" } },
      input: [
        {
          role: "user",
          content: [
            {
              type: "input_file",
              filename: req.file.originalname,
              file_data: `data:application/pdf;base64,${base64Pdf}`
            },
            {
              type: "input_text",
              text: `Extract data from this ${tab.toUpperCase()} insurance document. ${tabSchemas[tab]}`
            }
          ]
        }
      ]
    });

    const extracted = JSON.parse(response.output_text);
    res.json({ success: true, data: extracted });
  } catch (err) {
    console.error("Extraction error:", err);
    res.status(500).json({ error: err.message || "Extraction failed." });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});