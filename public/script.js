// foremostParser.js — Plain-JS Foremost Dec Page & ForemostSTAR Billing Parser (No AI API needed)

const FOREMOST_ENDORSEMENTS = {
  "11431": "Vacancy/Unoccupancy Rule (Form 11431): Coverage is reduced to 60% if the home is vacant or unoccupied for 30+ days without being rated as vacant.",
  "11436": "Replacement Cost on Personal Property (Form 11436): Pays to replace damaged belongings with new items of like kind and quality without depreciation.",
  "11437": "Replacement Cost on Dwelling + Ordinance/Law (Form 11437): Pays replacement cost for partial losses and up to 10% for building code upgrades. Roofs 15+ years old (or without age verification) settle on a scheduled/depreciated roof payment.",
  "11442": "Water Backup of Sewers or Drains (Form 11442): Up to $5,000 coverage for abrupt water/sewage backup from sewers, drains, or sump pumps ($250 deductible).",
  "11429": "Personal Injury Liability (Form 11429): Extends liability coverage to personal injury claims such as libel, slander, wrongful eviction, or invasion of privacy.",
  "12002": "Dwelling Fire Three — Owner Occupied (Form 12002).",
  "12003": "Dwelling Fire Three — Landlord / Rental (Form 12003)."
};

function cleanMoney(val) {
  if (!val) return 0;
  const num = parseFloat(String(val).replace(/[^0-9.]/g, ""));
  return Number.isFinite(num) ? num : 0;
}

function formatMoney(num) {
  return "$" + (Number(num) || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function basePolicyNumber(pol) {
  return String(pol || "").trim().replace(/-\d{2}$/, "").toUpperCase();
}

function normalizeAddress(addr) {
  return String(addr || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function matchFirst(text, regex, group = 1) {
  const m = text.match(regex);
  return m && m[group] ? m[group].trim() : "";
}

// ─── 1. PARSE FOREMOSTSTAR BILLING PRINTOUT ─────────────────────────────────
function parseForemostBilling(rawText) {
  const flat = rawText.replace(/\r/g, "\n");
  const oneLine = flat.replace(/\s+/g, " ");

  const policyNumber = matchFirst(oneLine, /(\d{3}-\d{10}-\d{2})/);
  const policyTerm = matchFirst(oneLine, /(\d{2}\/\d{2}\/\d{4}\s*-\s*\d{2}\/\d{2}\/\d{4})/);
  const occupancy = /Landlord\/Rental/i.test(oneLine) ? "Rental" : "Primary";

  const dwellingAddress = matchFirst(flat, /Dwelling Address\s*\n\s*([^\n]+)/i);
  const currentAmountDue = matchFirst(oneLine, /Current Amount Due:\s*\$?\s*([\d,]+\.\d{2})/i);
  const currentDueDate = matchFirst(oneLine, /Current Due Date:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);
  const nextPaymentAmount = matchFirst(oneLine, /Next Payment Due Amount:\s*\$?\s*([\d,]+\.\d{2})/i);
  const nextPaymentDueDate = matchFirst(oneLine, /Next Payment Due Date:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i);

  const totalPolicyPremium = matchFirst(oneLine, /Total Policy Premium:[^$]*\$\s*([\d,]+\.\d{2})/i);
  const serviceFees = matchFirst(oneLine, /Service Fees\s*\$?\s*([\d,]+\.\d{2})/i);
  const totalPolicyCost = matchFirst(oneLine, /Total Policy Cost:[^$]*\$\s*([\d,]+\.\d{2})/i);
  const totalPaid = matchFirst(oneLine, /Total Paid to Date:[^$]*\$\s*([\d,]+\.\d{2})/i);
  const outstandingBalance = matchFirst(oneLine, /Outstanding Balance:[^$]*\$?\s*([\d,]+\.\d{2})/i);

  const autoPayYes = /AutoPay:\s*Yes/i.test(oneLine);
  const autoPayAcct = matchFirst(oneLine, /(Checking[^\n]*\d{4})/i);
  const paymentMethod = autoPayYes
    ? `AutoPay (${autoPayAcct || "Checking"})`
    : "Direct Bill";

  const monthlyNum = cleanMoney(nextPaymentAmount) || cleanMoney(currentAmountDue);
  const annualNum = cleanMoney(totalPolicyCost) || cleanMoney(totalPolicyPremium);
  const dueDate = currentDueDate || nextPaymentDueDate;

  return {
    docType: "billing",
    carrier: "Foremost Insurance Company",
    policyNumber,
    policyTerm,
    occupancy,
    address: dwellingAddress,
    paymentMethod,
    currentAmountDue: currentAmountDue ? `$${currentAmountDue}` : "$0.00",
    currentDueDate,
    nextPaymentAmount: nextPaymentAmount ? `$${nextPaymentAmount}` : "",
    nextPaymentDueDate,
    monthlyNum,
    monthlyDisplay: monthlyNum ? `${formatMoney(monthlyNum)} / mo` : "",
    dueDate,
    annualPremiumNum: annualNum,
    annualPremium: annualNum ? formatMoney(annualNum) : "",
    serviceFees: serviceFees ? `$${serviceFees}` : "",
    totalPaid: totalPaid ? `$${totalPaid}` : "",
    outstandingBalance: outstandingBalance ? `$${outstandingBalance}` : ""
  };
}

// ─── 2. PARSE FOREMOST DECLARATIONS PAGE ────────────────────────────────────
function parseForemostDecPage(rawText) {
  const flat = rawText.replace(/\r/g, "\n");
  const oneLine = flat.replace(/\s+/g, " ");

  const policyNumber = matchFirst(oneLine, /POLICY NUMBER:\s*([\d-]+)/i);
  const startDate = matchFirst(oneLine, /POLICY PERIOD BEGINNING\s*(\d{2}\/\d{2}\/\d{2,4})/i);
  const endDate = matchFirst(oneLine, /ENDING\s*(\d{2}\/\d{2}\/\d{2,4})/i);
  const policyTerm = startDate && endDate ? `${startDate} - ${endDate}` : "";

  const address = matchFirst(flat, /PREMISES\s*(?:DESCRIPTION:)?\s*\n\s*([^\n]+(?:\n[^\n]+)?)/i)
    .replace(/DESCRIPTION:/i, "")
    .replace(/\s+/g, " ")
    .trim();

  const occupancy = matchFirst(oneLine, /OCCUPANCY:\s*(PRIMARY|RENTAL|SEASONAL|VACANT)/i) || "Primary";
  const yearBuilt = matchFirst(oneLine, /YR\.\s*BUILT:\s*(\d{4})/i);
  const construction = matchFirst(oneLine, /CONSTRUCTION:\s*([A-Z]+)/i);
  const formType = matchFirst(oneLine, /FORM:\s*([A-Z0-9]+)/i);

  const deductible = matchFirst(oneLine, /DEDUCTIBLE OF:\s*([^\n]+?ALL PERILS)/i) ||
    matchFirst(oneLine, /DEDUCTIBLE OF:\s*(\$[\d,]+|\d+%)/i);

  const coverages = [];
  const dwellingLim = matchFirst(oneLine, /A\.\s*DWELLING\s*\$?\s*([\d,]+)/i);
  if (dwellingLim) coverages.push({ name: "Coverage A — Dwelling", limit: `$${dwellingLim}`, deductible: deductible || "—" });

  const persPropLim = matchFirst(oneLine, /C\.\s*PERSONAL PROPERTY\s*\$?\s*([\d,]+)/i);
  if (persPropLim) coverages.push({ name: "Coverage C — Personal Property", limit: `$${persPropLim}`, deductible: deductible || "—" });

  const lossOfRents = matchFirst(oneLine, /D\.\s*LOSS OF RENTS\s*\$?\s*([\d,]+)/i);
  if (lossOfRents) coverages.push({ name: "Coverage D — Loss of Rents", limit: `$${lossOfRents}`, deductible: "None" });

  const liability = matchFirst(oneLine, /F\.\s*(?:PERSONAL|PREMISES)\s*LIABILITY\s*\$?\s*([\d,]+\s*EA\s*ACCIDENT)/i);
  if (liability) {
    const label = /PREMISES LIABILITY/i.test(oneLine) ? "Coverage F — Premises Liability" : "Coverage F — Personal Liability";
    coverages.push({ name: label, limit: `$${liability.replace(/^\$/, "")}`, deductible: "None" });
  }

  const medPay = matchFirst(oneLine, /G\.\s*MEDICAL PAYMENTS\s*\$?\s*([\d,]+\s*EA\s*PERSON)/i);
  if (medPay) coverages.push({ name: "Coverage G — Medical Payments", limit: `$${medPay.replace(/^\$/, "")}`, deductible: "None" });

  const annualPremiumStr = matchFirst(oneLine, /TOTAL ANNUAL POLICY PREMIUM\s*\$?\s*([\d,]+\.\d{2})/i);
  const annualNum = cleanMoney(annualPremiumStr);

  // Detect Foremost Endorsement Codes
  const endorsementCodes = Object.keys(FOREMOST_ENDORSEMENTS).filter(code =>
    new RegExp(`\\b${code}\\b`).test(oneLine)
  );

  // Detect common discounts
  const notes = [];
  if (/BURGLAR ALARM/i.test(oneLine)) notes.push("Burglar Alarm Discount");
  if (/CENTRAL ALARM/i.test(oneLine)) notes.push("Central Alarm Discount");
  if (/INSURED AGE/i.test(oneLine)) notes.push("Insured Age Discount");
  if (/MULTI-POLICY/i.test(oneLine)) notes.push("Multi-Policy Discount");
  if (/TENANT SCREENING/i.test(oneLine)) notes.push("Tenant Screening Discount");

  const propertyDetails = [
    { label: "Occupancy", value: occupancy },
    { label: "Year Built", value: yearBuilt || "—" },
    { label: "Construction", value: construction || "—" },
    { label: "Form", value: formType || "DF3" }
  ];

  return {
    docType: "declarations",
    carrier: "Foremost Insurance Company",
    policyNumber,
    policyTerm,
    occupancy,
    address,
    deductible,
    propertyDetails,
    coverages,
    endorsementCodes,
    notes,
    annualPremiumNum: annualNum,
    annualPremium: annualNum ? formatMoney(annualNum) : ""
  };
}

// ─── 3. MAIN DETECTOR ───────────────────────────────────────────────────────
function parseForemostDocument(rawText) {
  if (/ForemostSTAR Policy|Current Payment Information|Total Policy Cost/i.test(rawText)) {
    return parseForemostBilling(rawText);
  }
  return parseForemostDecPage(rawText);
}

// ─── 4. MERGE INTO CLIENT FILE + AUTO-SUM PREMIUMS + BUILD CHAT SUMMARY ─────
function mergeForemostIntoClient(clientData, parsed) {
  const cd = JSON.parse(JSON.stringify(clientData || {}));
  cd.profile = cd.profile || {};
  cd.profile.sections = cd.profile.sections || {
    auto: { label: "Auto", icon: "fa-car", percent: 0, statusText: "No information on file" },
    home: { label: "Home", icon: "fa-house", percent: 0, statusText: "No information on file" },
    life: { label: "Life", icon: "fa-heart-pulse", percent: 0, statusText: "No information on file" }
  };
  cd.policies = cd.policies || {};
  cd.policies.homes = Array.isArray(cd.policies.homes) ? cd.policies.homes : [];

  // If an older single home policy exists and homes[] is empty, migrate it into homes[]
  if (!cd.policies.homes.length && cd.policies.home && cd.policies.home.policyNumber) {
    cd.policies.homes.push({ ...cd.policies.home });
  }

  // Match existing property by base policy number or street address
  const incomingBase = basePolicyNumber(parsed.policyNumber);
  const incomingAddr = normalizeAddress(parsed.address);

  let target = cd.policies.homes.find(h => {
    const hBase = basePolicyNumber(h.policyNumber);
    const hAddr = normalizeAddress(h.address);
    return (incomingBase && hBase && incomingBase === hBase) ||
      (incomingAddr && hAddr && (hAddr.includes(incomingAddr) || incomingAddr.includes(hAddr)));
  });

  if (!target) {
    target = {
      id: "home-" + (cd.policies.homes.length + 1),
      title: parsed.occupancy === "Rental" ? "Landlord / Rental Declarations" : "Homeowners Declarations",
      percent: 100,
      statusLabel: "Declaration page on file",
      carrier: parsed.carrier || "Foremost Insurance Company",
      policyNumber: parsed.policyNumber || "",
      term: parsed.policyTerm || "",
      occupancy: parsed.occupancy || "Primary",
      address: parsed.address || "",
      monthlyApprox: "",
      monthlyNum: 0,
      annualPremium: "",
      annualPremiumNum: 0,
      dueDate: "",
      paymentMethod: "",
      outstandingBalance: "",
      totalPaid: "",
      decPdfPath: "",
      propertyDetails: [],
      coverages: [],
      endorsementCodes: [],
      notes: []
    };
    cd.policies.homes.push(target);
  }

  // Merge fields without erasing existing data from the other document type
  if (parsed.policyNumber) target.policyNumber = parsed.policyNumber;
  if (parsed.policyTerm) target.term = parsed.policyTerm;
  if (parsed.occupancy) {
    target.occupancy = parsed.occupancy;
    target.title = /rental/i.test(parsed.occupancy) ? "Landlord / Rental Declarations" : "Homeowners Declarations";
  }
  if (parsed.address && parsed.address.length > (target.address || "").length) {
    target.address = parsed.address;
  }
  if (parsed.annualPremiumNum) {
    target.annualPremiumNum = parsed.annualPremiumNum;
    target.annualPremium = parsed.annualPremium;
  }

  if (parsed.docType === "declarations") {
    if (parsed.propertyDetails?.length) target.propertyDetails = parsed.propertyDetails;
    if (parsed.coverages?.length) target.coverages = parsed.coverages;
    if (parsed.endorsementCodes?.length) target.endorsementCodes = parsed.endorsementCodes;
    if (parsed.notes?.length) target.notes = parsed.notes;
    target.percent = 100;
    target.statusLabel = "Declaration page on file";
  }

  if (parsed.docType === "billing") {
    if (parsed.monthlyNum) {
      target.monthlyNum = parsed.monthlyNum;
      target.monthlyApprox = parsed.monthlyDisplay;
    }
    if (parsed.dueDate) target.dueDate = parsed.dueDate;
    if (parsed.paymentMethod) target.paymentMethod = parsed.paymentMethod;
    if (parsed.outstandingBalance) target.outstandingBalance = parsed.outstandingBalance;
    if (parsed.totalPaid) target.totalPaid = parsed.totalPaid;
    target.percent = 100;
    target.statusLabel = "Active policy on file";
  }

  // Keep legacy single cd.policies.home synced to Primary home (or first home)
  const primaryHome = cd.policies.homes.find(h => /primary/i.test(h.occupancy)) || cd.policies.homes[0];
  if (primaryHome) {
    cd.policies.home = { ...cd.policies.home, ...primaryHome };
    if (!cd.profile.address && primaryHome.address) {
      cd.profile.address = primaryHome.address;
      cd.policies.garagingAddress = primaryHome.address;
    }
  }

  // Auto-sum premiums across all homes
  const totalMonthly = cd.policies.homes.reduce((sum, h) => sum + (Number(h.monthlyNum) || 0), 0);
  const totalAnnual = cd.policies.homes.reduce((sum, h) => sum + (Number(h.annualPremiumNum) || 0), 0);

  if (totalMonthly > 0) {
    cd.profile.approxMonthly = Number(totalMonthly.toFixed(2));
  }

  // Build combined due dates & billing summary
  const dueDates = [];
  cd.policies.homes.forEach(h => {
    if (h.dueDate) {
      const label = /rental/i.test(h.occupancy) ? "Rental" : "Home";
      dueDates.push({ line: label, day: h.dueDate });
    }
  });
  if (dueDates.length) cd.profile.dueDates = dueDates;

  cd.billing = {
    ...(cd.billing || {}),
    annualPremium: totalAnnual ? formatMoney(totalAnnual) : (cd.billing?.annualPremium || ""),
    paymentMethod: primaryHome?.paymentMethod || cd.billing?.paymentMethod || "",
    regularInstallmentAmount: totalMonthly ? formatMoney(totalMonthly) : (cd.billing?.regularInstallmentAmount || ""),
    installmentFeeNote: "Includes $2.00/mo Foremost installment fee per policy",
    schedule: cd.policies.homes.map(h => ({
      dueDate: h.dueDate || "See Policy",
      amount: h.monthlyApprox || h.annualPremium || "—",
      note: `${h.occupancy || "Property"} — ${h.address || h.policyNumber}${h.outstandingBalance ? ` (Bal: ${h.outstandingBalance})` : ""}`
    }))
  };

  // Mark Home section 100% complete
  cd.profile.sections.home.percent = 100;
  cd.profile.sections.home.statusText =
    cd.policies.homes.length > 1
      ? `${cd.policies.homes.length} properties on file`
      : "Declaration page on file";

  // Build clean plain-English policyKnowledge for the Groq chatbot
  const knowledgeBlocks = cd.policies.homes.map(h => {
    const covText = (h.coverages || []).map(c => `${c.name}: ${c.limit} (Ded: ${c.deductible})`).join("; ");
    const endText = (h.endorsementCodes || [])
      .map(code => FOREMOST_ENDORSEMENTS[code])
      .filter(Boolean)
      .join(" ");
    return [
      `[${(h.occupancy || "HOME").toUpperCase()} — ${h.address || h.policyNumber}]`,
      `Carrier: ${h.carrier} | Policy #: ${h.policyNumber} | Term: ${h.term}`,
      `Annual Cost: ${h.annualPremium || "—"} | Monthly: ${h.monthlyApprox || "—"} | Next Due: ${h.dueDate || "—"} | Method: ${h.paymentMethod || "—"} | Paid: ${h.totalPaid || "—"} | Balance: ${h.outstandingBalance || "—"}`,
      covText ? `Coverages: ${covText}` : "",
      endText ? `Endorsements & Rules: ${endText}` : "",
      `Standard Exclusions: Flood, Mold, and Earthquake are not covered unless endorsed. Foremost Billing: 1-800-532-4221. Foremost 24/7 Claims: 1-800-527-3907.`
    ].filter(Boolean).join("\n");
  });

  cd.policyKnowledge = knowledgeBlocks.join("\n\n");
  return cd;
}

module.exports = {
  parseForemostDocument,
  mergeForemostIntoClient
};