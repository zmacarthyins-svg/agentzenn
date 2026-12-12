const express = require("express");
const multer = require("multer");
const path = require("path");
const OpenAI = require("openai");

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

// 1. GROQ CLIENT (For chat & everything else)
const groq = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: "https://api.groq.com/openai/v1"
});

// 2. GEMINI CONFIG (Strictly for reading scanned/digital PDFs)
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

app.use(express.static(path.join(__dirname, "public")));
app.use(express.json());

const tabSchemas = {
  home: `Return ONLY a valid JSON object with this exact structure (use "" for missing text, false for missing booleans):
  {
    "policyInfo": {
      "carrier": "", "policyNumber": "", "form": "", "packageTier": "",
      "inceptionDate": "", "effectiveDate": "", "termDate": "", "dwellingUse": "",
      "propertyType": "Standard Home or Mobile / Manufactured Home",
      "address": "", "ratingState": "", "county": "", "territory": "",
      "fireProtectionClass": "", "annualPremium": "", "taxesFees": "", "totalDiscounts": "",
      "mobileHome": {
        "manufacturer": "", "modelNumber": "", "serialVin": "",
        "hudTag": "", "widthSize": "", "yearManufactured": "", "tieDownSkirting": ""
      }
    },
    "coreCoverages": {
      "dwelling": { "limit": "", "deductible": "", "premium": "" },
      "extendedReplacementCost": { "limit": "", "deductible": "", "premium": "" },
      "otherStructures": { "limit": "", "deductible": "", "premium": "" },
      "personalProperty": { "limit": "", "deductible": "", "premium": "" },
      "replacementCostPP": { "limit": "", "deductible": "", "premium": "" },
      "ppComprehensive": { "limit": "", "deductible": "", "premium": "" },
      "scheduledPP": { "limit": "", "deductible": "", "premium": "" },
      "aleLossOfRents": { "limit": "", "deductible": "", "premium": "" },
      "liability": { "limit": "", "deductible": "", "premium": "" },
      "medicalPayments": { "limit": "", "deductible": "", "premium": "" },
      "personalInjuryLiability": { "limit": "", "deductible": "", "premium": "" }
    },
    "specialty": {
      "waterBackup": "", "serviceLine": "", "equipmentBreakdown": "", "roofMatching": "",
      "marring": "", "earthquakeMasonry": "", "lossAssessment": "", "businessPP": "",
      "permittedIncidentalBusiness": "", "watercraft": "", "vehiclesConveyances": "",
      "theftConstructionMaterial": "", "homeSharing": "", "unrelatedNamedInsured": "",
      "additionalResidences": "", "onPremisesStructuresRented": ""
    },
    "exclusions": {
      "specificStructure": "", "trampolineLiability": "", "animalLiability": ""
    },
    "discounts": {
      "burglarAlarm": false, "centralFireAlarm": false, "smokeDetector": false,
      "deadbolt": false, "smartHome": false, "earlyShopping": false,
      "insuredFullPay": false, "insuredAge": false, "claimsFree": false, "platinumPackage": false
    }
  }`,

  auto: `Return ONLY a valid JSON object with this exact structure (use "" for missing text, false for missing booleans):
  {
    "policyBilling": {
      "carrier": "", "policyNumber": "", "state": "", "garagingZip": "", "policyTerm": "",
      "payPlan": "", "totalPremium": "", "downPayment": "", "installments": "", "totalDiscounts": ""
    },
    "vehicles": [
      {
        "year": "", "make": "", "model": "", "vin": "", "rideshare": "No",
        "coverages": {
          "biPd": { "limit": "", "premium": "" },
          "pip": { "limit": "", "premium": "" },
          "um": { "limit": "", "premium": "" },
          "uim": { "limit": "", "premium": "" },
          "medical": { "limit": "", "premium": "" },
          "otc": { "limit": "", "premium": "" },
          "col": { "limit": "", "premium": "" },
          "rental": { "limit": "", "premium": "" },
          "towing": { "limit": "", "premium": "" },
          "other": { "limit": "", "premium": "" }
        },
        "vehiclePremiumTotal": ""
      }
    ],
    "drivers": [
      {
        "name": "", "dob": "", "genderMarital": "", "licenseNumber": "",
        "violations": [
          { "type": "", "otherText": "", "fault": "", "date": "" }
        ]
      }
    ],
    "priorInsurance": {
      "proofOfPrior": "", "expirationDate": "", "previousLimits": "",
      "priorCarrier": "", "priorCarrierOther": ""
    },
    "discounts": {
      "homeowner": false, "matureSenior": false, "goodStudent": false,
      "antiLockBrakes": false, "antiTheftDevice": false, "airBag": false, "antiTheftRecovery": false
    }
  }`,

  life: `Return ONLY a valid JSON object with this exact structure (use "" for missing text; policyType must be "Term", "Universal Life / IUL", or "Whole Life"):
  {
    "core": {
      "policyType": "Term", "carrier": "", "policyNumber": "", "issueAge": "",
      "rateClass": "", "deathBenefit": "", "premiumOutlay": "", "dueDate": "",
      "beneficiaries": "", "livingBenefitRiders": ""
    },
    "term": {
      "termLength": "", "guaranteedLevelPremium": "", "postTermRenewalRate": "",
      "convertible": "", "conversionDeadline": ""
    },
    "universal": {
      "currentPolicyValue": "", "cashSurrenderValue": "", "availableLoanAmount": "",
      "interestIrr": "", "floorCap": "", "netPremiumOutlay": ""
    },
    "whole": {
      "cashValue": "", "cashSurrenderValue": "", "availableLoanAmount": "",
      "currentAnnualDividend": "", "dividendOption": "", "cumulativePremiumOutlay": "", "paidUpStatus": ""
    }
  }`,

  billing: `Return ONLY a valid JSON object with this exact structure (use "" for missing text):
  {
    "account": {
      "carrier": "", "policyNumber": "", "policyType": "", "status": "",
      "policyTerm": "", "origInceptionDate": "", "namedInsured": "", "address": ""
    },
    "currentPayment": {
      "currentAmountDue": "", "currentDueDate": "", "billingStatus": "",
      "payPlan": "", "autoPay": "", "autoPayMethod": "", "escrowBilled": "", "paperlessBilling": ""
    },
    "balances": {
      "totalPolicyPremium": "", "taxesSurcharges": "", "serviceFees": "",
      "totalPolicyCost": "", "totalPaidToDate": "", "outstandingBalance": "",
      "lastPaymentReceived": "", "lastPaymentDate": ""
    },
    "scheduleAlerts": {
      "nextPaymentAmount": "", "nextPaymentDate": "",
      "pendingPayments": "", "scheduledFutureActivity": "", "processDate": ""
    }
  }`,
  "quote-auto": `Return ONLY a valid JSON object with this exact structure (use "" for missing text):
  {
    "plan": "", "monthly": "", "downPayment": "", "termTotal": "",
    "biPd": "", "umUim": "", "compColl": "",
    "rental": "", "roadside": "", "medPip": "", "notes": ""
  }`,

  "quote-home": `Return ONLY a valid JSON object with this exact structure (use "" for missing text; for notIncluded, list key exclusions or missing coverages like Flood, Service Line, Roof ACV, or excluded perils):
  {
    "plan": "", "annualPrice": "", "dwelling": "", "deductible": "",
    "waterBackup": "", "notIncluded": ""
  }`,

  "quote-life": `Return ONLY a valid JSON object with this exact structure (use "" for missing text):
  {
    "plan": "", "monthly": "", "deathBenefit": "",
    "typeTerm": "", "livingBenefits": "", "notes": ""
  }`
};
// ==========================================
// PDF EXTRACTION ROUTE -> USES GEMINI
// ==========================================
app.post("/api/extract/:tab", upload.single("file"), async (req, res) => {
  try {
    const tab = req.params.tab;
    if (!tabSchemas[tab]) return res.status(400).json({ error: "Invalid tab." });
    if (!req.file) return res.status(400).json({ error: "No file uploaded." });
    if (!GEMINI_API_KEY) {
      return res.status(500).json({ error: "GEMINI_API_KEY is missing in Render." });
    }

    const pdfBase64 = req.file.buffer.toString("base64");
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `You are an expert insurance declaration page extractor. Visually read this ${tab.toUpperCase()} insurance PDF (even if scanned) and populate every matching slot accurately. ${tabSchemas[tab]}`
              },
              {
                inline_data: {
                  mime_type: req.file.mimetype || "application/pdf",
                  data: pdfBase64
                }
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json"
        }
      })
    });

    const geminiResult = await response.json();
    if (!response.ok) {
      throw new Error(geminiResult.error?.message || "Gemini PDF extraction failed.");
    }

    const rawText = geminiResult.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
    const extracted = JSON.parse(rawText);
    res.json({ success: true, data: extracted });
  } catch (err) {
    console.error("PDF Extraction error:", err);
    res.status(500).json({ error: err.message || "Extraction failed." });
  }
});

// ==========================================
// CHAT / GENERAL AI ROUTE -> KEEPS GROQ
// ==========================================
app.post("/api/chat", async (req, res) => {
  try {
    const { messages, message } = req.body;
    const chatMessages = messages || [{ role: "user", content: message || "" }];

    const completion = await groq.chat.completions.create({
      model: process.env.OPENAI_MODEL || "openai/gpt-oss-120b",
      temperature: 0.7,
      messages: chatMessages
    });

    res.json({
      success: true,
      reply: completion.choices[0]?.message?.content || ""
    });
  } catch (err) {
    console.error("Groq chat error:", err);
    res.status(500).json({ error: err.message || "Chat failed." });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`AgentZenn running on port ${PORT} (PDF: Gemini | Chat: Groq)`);
});