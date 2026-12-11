const express = require("express");
const multer = require("multer");
const path = require("path");
const pdfParse = require("pdf-parse");
const OpenAI = require("openai");

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

// Point to Groq using your existing Render OPENAI_API_KEY
const groq = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: "https://api.groq.com/openai/v1"
});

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
  }`
};

app.post("/api/extract/:tab", upload.single("file"), async (req, res) => {
  try {
    const tab = req.params.tab;
    if (!tabSchemas[tab]) return res.status(400).json({ error: "Invalid tab." });
    if (!req.file) return res.status(400).json({ error: "No file uploaded." });

    // Extract text from the uploaded PDF
    const pdfData = await pdfParse(req.file.buffer);
    const pdfText = (pdfData.text || "").trim();

    if (!pdfText) {
      return res.status(400).json({ error: "Could not read text from this PDF (it may be a scanned image)." });
    }

    // Send PDF text to Groq for structured JSON extraction
    const completion = await groq.chat.completions.create({
      model: process.env.OPENAI_MODEL || "llama-3.3-70b-versatile",
      response_format: { type: "json_object" },
      temperature: 0,
      messages: [
        {
          role: "system",
          content: `You are an expert insurance declaration page extractor. Read the ${tab.toUpperCase()} insurance document text and populate every matching slot. ${tabSchemas[tab]}`
        },
        {
          role: "user",
          content: pdfText
        }
      ]
    });

    const extracted = JSON.parse(completion.choices[0].message.content);
    res.json({ success: true, data: extracted });
  } catch (err) {
    console.error("Extraction error:", err);
    res.status(500).json({ error: err.message || "Extraction failed." });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`AgentZenn (Groq) running on port ${PORT}`);
});