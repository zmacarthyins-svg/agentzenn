// public/script.js — Local Policy Parser, Premium Aggregator & File Manager (No AI API needed)

const FOREMOST_ENDORSEMENTS = {
  "11431": "Vacancy/Unoccupancy Rule (Form 11431): Coverage is reduced to 60% if the home is vacant or unoccupied for 30+ days without being rated as vacant.",
  "11436": "Replacement Cost on Personal Property (Form 11436): Pays to replace damaged belongings with new items of like kind and quality without depreciation.",
  "11437": "Replacement Cost on Dwelling + Ordinance/Law (Form 11437): Pays replacement cost for partial losses and up to 10% for building code upgrades. Roofs 15+ years old settle on a scheduled/depreciated roof payment.",
  "11442": "Water Backup of Sewers or Drains (Form 11442): Up to $5,000 coverage for abrupt water/sewage backup from sewers, drains, or sump pumps ($250 deductible).",
  "11429": "Personal Injury Liability (Form 11429): Extends liability coverage to personal injury claims such as libel, slander, wrongful eviction, or invasion of privacy.",
  "12002": "Dwelling Fire Three — Owner Occupied (Form 12002).",
  "12003": "Dwelling Fire Three — Landlord / Rental (Form 12003)."
};

const HOME_DISCOUNT_LABELS = [
  "Burglar Alarm",
  "Central Fire Alarm",
  "Smoke Detector",
  "Deadbolt",
  "Smart Home",
  "Early Shopping",
  "Insured Full Pay",
  "Insured Age",
  "Claims Free",
  "Platinum Package",
  "Multi-Policy",
  "Tenant Screening"
];

function cleanMoney(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (!val) return 0;
  const num = parseFloat(String(val).replace(/[^0-9.-]/g, ""));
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

function extractLabeledValue(text, labels, pattern) {
  for (const label of labels) {
    const value = matchFirst(text, new RegExp(`${label}\\s*[:#-]?\\s*(${pattern})`, "i"));
    if (value) return value;
  }
  return "";
}

function createEmptyHomeSlot(index = 1) {
  return {
    id: "home-" + index + "-" + Date.now(),
    title: "Homeowners Declarations",
    percent: 0,
    statusLabel: "No policy on file",
    carrier: "",
    policyNumber: "",
    policyForm: "",
    packageTier: "",
    inceptionDate: "",
    effectiveDate: "",
    term: "",
    occupancy: "Primary",
    address: "",
    ratingState: "",
    ratingCounty: "",
    territory: "",
    fireProtectionClass: "",
    roofAge: "",
    yearBuilt: "",
    construction: "",
    // Mobile / Manufactured Home fields
    mobileManufacturer: "",
    mobileModelNumber: "",
    mobileSerialVin: "",
    mobileHudTag: "",
    mobileWidthSize: "",
    mobileYear: "",
    mobileTieDown: "",
    // Premium & Billing
    monthlyApprox: "",
    monthlyNum: 0,
    annualPremium: "",
    annualPremiumNum: 0,
    taxesFees: "",
    discountsTotal: "",
    dueDate: "",
    paymentMethod: "",
    outstandingBalance: "",
    totalPaid: "",
    decPdfPath: "",
    // Structured ForemostSTAR Coverage Slots
    coverages: [],
    specialtyCoverages: {},
    exclusions: {
      specificStructure: "No Exclusion",
      trampolineLiability: "No Exclusion",
      animalLiability: "No Exclusion"
    },
    discounts: [],
    endorsementCodes: [],
    propertyDetails: [],
    notes: []
  };
}

function createEmptyAutoSlot() {
  return {
    id: "auto",
    title: "Auto Insurance Declarations",
    percent: 0,
    statusLabel: "No policy on file",
    carrier: "",
    policyNumber: "",
    state: "",
    garagingZip: "",
    term: "",
    payPlan: "",
    totalPremium: "",
    annualPremiumNum: 0,
    downPayment: "",
    monthlyApprox: "",
    monthlyNum: 0,
    dueDate: "",
    discountsTotal: "",
    decPdfPath: "",
    vehicles: [],
    drivers: [],
    priorInsurance: {
      proofOfPrior: "No",
      priorCarrier: "",
      priorCarrierOther: "",
      expirationDate: "",
      previousLimits: ""
    },
    discounts: [],
    coverages: [],
    notes: []
  };
}

function createEmptyLifeSlot(index = 1) {
  return {
    id: "life-" + index + "-" + Date.now(),
    title: "Life Insurance Declarations",
    percent: 0,
    statusLabel: "No policy on file",
    policyType: "Term",
    carrier: "",
    policyNumber: "",
    issueAge: "",
    rateClass: "",
    deathBenefit: "",
    monthlyApprox: "",
    monthlyNum: 0,
    annualPremium: "",
    annualPremiumNum: 0,
    dueDate: "",
    decPdfPath: "",
    // Term specific
    termLength: "",
    postTermRate: "",
    isConvertible: "Yes",
    conversionDeadline: "",
    // Universal / IUL & Whole Life shared
    interestRate: "",
    floorCap: "",
    cashValue: "",
    surrenderValue: "",
    borrowAmount: "",
    netPremiumOutlay: "",
    // Whole Life specific
    annualDividend: "",
    dividendOption: "",
    cumulativeOutlay: "",
    paidUpStatus: "",
    beneficiaries: [],
    coverages: [],
    notes: []
  };
}

// ─── 1. PARSE FOREMOSTSTAR BILLING PRINTOUT ─────────────────────────────────
function parseForemostBilling(rawText, sectionHint = "home") {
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
  const totalPolicyCost = matchFirst(oneLine, /Total Policy Cost:[^$]*\$\s*([\d,]+\.\d{2})/i);
  const totalPaid = matchFirst(oneLine, /Total Paid to Date:[^$]*\$\s*([\d,]+\.\d{2})/i);
  const outstandingBalance = matchFirst(oneLine, /Outstanding Balance:[^$]*\$\s*([\d,]+\.\d{2})/i);

  const autoPayYes = /AutoPay:\s*Yes/i.test(oneLine);
  const autoPayAcct = matchFirst(oneLine, /(Checking[^\n]*\d{4})/i);
  const paymentMethod = autoPayYes ? `AutoPay (${autoPayAcct || "Checking"})` : "Direct Bill";

  const monthlyNum = cleanMoney(nextPaymentAmount) || cleanMoney(currentAmountDue);
  const annualNum = cleanMoney(totalPolicyCost) || cleanMoney(totalPolicyPremium);
  const dueDate = currentDueDate || nextPaymentDueDate;

  return {
    docType: "billing",
    section: sectionHint,
    carrier: "Foremost Insurance Company",
    policyNumber,
    policyTerm,
    occupancy,
    address: dwellingAddress,
    paymentMethod,
    monthlyNum,
    monthlyDisplay: monthlyNum ? `${formatMoney(monthlyNum)} / mo` : "",
    dueDate,
    annualPremiumNum: annualNum,
    annualPremium: annualNum ? formatMoney(annualNum) : "",
    totalPaid: totalPaid ? `$${totalPaid}` : "",
    outstandingBalance: outstandingBalance ? `$${outstandingBalance}` : ""
  };
}

// ─── 2. PARSE FOREMOSTSTAR QUOTE & DECLARATIONS PAGE ────────────────────────
function parseForemostHomeDoc(rawText) {
  const flat = rawText.replace(/\r/g, "\n");
  const oneLine = flat.replace(/\s+/g, " ");

  const policyNumber =
    matchFirst(oneLine, /POLICY NUMBER:\s*([\d-]+)/i) ||
    matchFirst(oneLine, /Quote Number\s*([A-Z0-9-]+)/i);

  const inceptionDate = matchFirst(oneLine, /Orig Policy Inception\s*(\d{2}\/\d{2}\/\d{4})/i);
  const effectiveDate = matchFirst(oneLine, /Effective Date\s*(\d{2}\/\d{2}\/\d{4})/i);
  const startDate = matchFirst(oneLine, /POLICY PERIOD BEGINNING\s*(\d{2}\/\d{2}\/\d{2,4})/i) || effectiveDate;
  const endDate = matchFirst(oneLine, /ENDING\s*(\d{2}\/\d{2}\/\d{2,4})/i);
  const policyTerm = startDate && endDate ? `${startDate} - ${endDate}` : (effectiveDate ? `Effective ${effectiveDate}` : "");

  const address =
    matchFirst(oneLine, /(\d+\s+[A-Z0-9\s]+,\s*[A-Z\s]+,\s*[A-Z]{2}\s*\d{5}(?:-\d{4})?)/i) ||
    matchFirst(flat, /PREMISES\s*(?:DESCRIPTION:)?\s*\n\s*([^\n]+(?:\n[^\n]+)?)/i)
      .replace(/DESCRIPTION:/i, "")
      .replace(/\s+/g, " ")
      .trim();

  const ratingState = matchFirst(oneLine, /Rating State:\s*([A-Z]{2})/i);
  const ratingCounty = matchFirst(oneLine, /Rating County:\s*([A-Z\s]+?)(?=\s+Territory:|\s+Fire Protection)/i);
  const territory = matchFirst(oneLine, /Territory:\s*([A-Z0-9]+)/i);
  const fireProtectionClass = matchFirst(oneLine, /Fire Protection Class:\s*(\d+)/i);
  const occupancy =
    matchFirst(oneLine, /Dwelling Use:\s*(Primary|Rental|Seasonal|Vacant)/i) ||
    matchFirst(oneLine, /OCCUPANCY:\s*(PRIMARY|RENTAL|SEASONAL|VACANT)/i) ||
    "Primary";

  const policyForm = /Foremost Choice/i.test(oneLine)
    ? "Foremost Choice Homeowners"
    : (/Dwelling Fire Three/i.test(oneLine) ? "Dwelling Fire Three" : matchFirst(oneLine, /FORM:\s*([A-Z0-9]+)/i));

  const packageTier = /Platinum Package/i.test(oneLine)
    ? "Platinum Package"
    : (/Plus Package/i.test(oneLine) ? "Plus Package" : (/Standard Package/i.test(oneLine) ? "Standard Package" : ""));

  const yearBuilt = matchFirst(oneLine, /YR\.\s*BUILT:\s*(\d{4})/i);
  const construction = matchFirst(oneLine, /CONSTRUCTION:\s*([A-Z]+)/i);
  const deductible =
    matchFirst(oneLine, /DEDUCTIBLE OF:\s*([^\n]+?ALL PERILS)/i) ||
    matchFirst(oneLine, /Dwelling\s+\$[\d,]+\s+([^\s]+(?:\s*\(\$[\d,]+\))?)/i);

  // Core Coverages
  const coverages = [];
  const addCov = (name, limit, ded = "—", prem = "") => {
    if (limit) coverages.push({ name, limit, deductible: ded, premium: prem });
  };

  const dwellingLim = matchFirst(oneLine, /(?:A\.\s*)?DWELLING\s+(\$[\d,]+)/i);
  const dwellingPrem = matchFirst(oneLine, /Dwelling\s+\$[\d,]+\s+[^\s]+\s+(\$[\d,]+\.\d{2})/i);
  addCov("Dwelling", dwellingLim, deductible || "—", dwellingPrem);

  if (/Extended Replacement Cost\s+Coverage Added/i.test(oneLine)) {
    const extPrem = matchFirst(oneLine, /Extended Replacement Cost\s+Coverage Added\s+(\$[\d,]+\.\d{2})/i);
    addCov("Extended Replacement Cost", "Coverage Added", "—", extPrem);
  }

  const otherStruct = matchFirst(oneLine, /Other Structures\s+(\$[\d,]+)/i);
  addCov("Other Structures", otherStruct, deductible || "—");

  const persProp =
    matchFirst(oneLine, /(?:C\.\s*)?PERSONAL PROPERTY\s+(\$[\d,]+)/i) ||
    matchFirst(oneLine, /Personal Property\s+(?:\$[\d,]+\s+)?(\$[\d,]+)/i);
  addCov("Personal Property", persProp, deductible || "—");

  if (/Replacement Cost Personal Property/i.test(oneLine)) {
    const rcppPrem = matchFirst(oneLine, /Replacement Cost Personal Property\s+(\$[\d,]+\.\d{2})/i);
    addCov("Replacement Cost Personal Property", "Coverage Added", "—", rcppPrem);
  }

  const ale =
    matchFirst(oneLine, /Additional Living Expense\s+(\$[\d,]+)/i) ||
    matchFirst(oneLine, /D\.\s*LOSS OF RENTS\s+(\$[\d,]+)/i);
  if (ale) addCov(/LOSS OF RENTS/i.test(oneLine) ? "Loss of Rents" : "Additional Living Expense", ale, "None");

  const liability =
    matchFirst(oneLine, /Comp Personal Liability\s+(\$[\d,]+)/i) ||
    matchFirst(oneLine, /F\.\s*(?:PERSONAL|PREMISES)\s*LIABILITY\s+(\$[\d,]+)/i);
  const liabPrem = matchFirst(oneLine, /Comp Personal Liability\s+\$[\d,]+\s+(\$[\d,]+\.\d{2})/i);
  addCov("Comprehensive Personal Liability", liability, "None", liabPrem);

  const medPay =
    matchFirst(oneLine, /Medical Payments\s+(\$[\d,]+)/i) ||
    matchFirst(oneLine, /G\.\s*MEDICAL PAYMENTS\s+(\$[\d,]+)/i);
  addCov("Medical Payments", medPay, "None");

  if (/Personal Injury Liability Coverage\s+Coverage Added/i.test(oneLine)) {
    addCov("Personal Injury Liability", "Coverage Added", "None");
  }

  // Specialty & Endorsement Slots
  const specialtyCoverages = {
    waterBackup: /Water Backup of Sewers or Drains\s+(\$[\d,]+)/i.test(oneLine)
      ? matchFirst(oneLine, /Water Backup of Sewers or Drains\s+(\$[\d,]+)/i)
      : "No Coverage",
    serviceLine: /Service Line Coverage\s+Coverage Added/i.test(oneLine) ? "Coverage Added" : "No Coverage",
    equipmentBreakdown: /Equipment Breakdown Enhancement\s+Coverage Added/i.test(oneLine) ? "Coverage Added" : "No Coverage",
    roofMatching: /Roof Covering[\s\S]{0,40}?Matching Coverage\s+(\$[\d,]+)/i.test(oneLine)
      ? matchFirst(oneLine, /Roof Covering[\s\S]{0,40}?Matching Coverage\s+(\$[\d,]+)/i)
      : "No Coverage",
    marringOtherThanMetal: /Marring Coverage Other Than Metal[\s\S]{0,30}?Coverage Added/i.test(oneLine)
      ? "Coverage Added"
      : "No Coverage",
    earthquakeInclMasonry: /Earthquake Including Masonry Veneer[\s\S]{0,30}?Coverage Added/i.test(oneLine)
      ? "Coverage Added"
      : "No Coverage",
    earthquakeExclMasonry: /Earthquake Excluding Masonry Veneer[\s\S]{0,30}?Coverage Added/i.test(oneLine)
      ? "Coverage Added"
      : "No Coverage",
    lossAssessment: matchFirst(oneLine, /Loss Assessment Increase\s+(\$[\d,]+)/i) || "No Coverage",
    personalPropComprehensive: /Personal Property Comprehensive[\s\S]{0,30}?Coverage Added/i.test(oneLine)
      ? "Coverage Added"
      : "No Coverage",
    scheduledPersonalProp: matchFirst(oneLine, /Scheduled Personal Property\s+(\$[\d,]+)/i) || "None",
    businessPersonalProp: matchFirst(oneLine, /Special Amt for Business Pers Prop\s+(\$[\d,]+)/i) || "$0",
    permittedIncidentalBusiness: /Permitted Incidental Business\s+Coverage Added/i.test(oneLine) ? "Coverage Added" : "No Coverage",
    watercraft: matchFirst(oneLine, /Special Amount for Watercraft\s+(\$[\d,]+)/i) || "No Coverage",
    vehiclesConveyances: matchFirst(oneLine, /Special Amount for Vehicles or[\s\S]{0,25}?Conveyances\s+(\$[\d,]+)/i) || "No Coverage",
    theftConstructionMaterial: /Theft of Construction Material\s+Coverage Added/i.test(oneLine) ? "Coverage Added" : "No Coverage",
    homeSharing: /Home Sharing\s+Coverage Added/i.test(oneLine) ? "Coverage Added" : "No Coverage",
    unrelatedNamedInsured: /Unrelated Named Insured\s+Coverage Added/i.test(oneLine) ? "Coverage Added" : "No Coverage",
    addlResidenceRented: /Add'l Residence - Rented to Others\s+Coverage Added/i.test(oneLine) ? "Coverage Added" : "No Coverage",
    addlResidenceOwnerOcc: /Add'l Residence - Owner-Occupied\s+Coverage Added/i.test(oneLine) ? "Coverage Added" : "No Coverage",
    onPremisesStructuresRented: matchFirst(oneLine, /On Premises Structures Rented to[\s\S]{0,20}?Others\s+(\$[\d,]+)/i) || "$0"
  };

  // Exclusions
  const exclusions = {
    specificStructure: /Specific Structure Exclusion\s+Exclusion/i.test(oneLine) ? "Excluded" : "No Exclusion",
    trampolineLiability: /Trampoline Liability Exclusion\s+Exclusion/i.test(oneLine) ? "Excluded" : "No Exclusion",
    animalLiability: /Animal Liability Exclusion\s+Exclusion/i.test(oneLine) ? "Excluded" : "No Exclusion"
  };

  // Discounts
  const discounts = HOME_DISCOUNT_LABELS.filter(label =>
    new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(oneLine)
  );
  const discountsTotal = matchFirst(oneLine, /Total Discounts\/Surcharges:\s*(-?\$?[\d,]+\.\d{2})/i);
  const taxesFees = matchFirst(oneLine, /Total Taxes & Fees:\s*\|?\s*\$?\s*([\d,]+\.\d{2})/i);

  const annualPremiumStr =
    matchFirst(oneLine, /Total 1 Year (?:Policy )?Premium:\s*\|?\s*\$?\s*([\d,]+\.\d{2})/i) ||
    matchFirst(oneLine, /TOTAL ANNUAL POLICY PREMIUM:?\s*\|?\s*\$?\s*([\d,]+\.\d{2})/i);
  const annualNum = cleanMoney(annualPremiumStr);

  const endorsementCodes = Object.keys(FOREMOST_ENDORSEMENTS).filter(code =>
    new RegExp(`\\b${code}\\b`).test(oneLine)
  );

  return {
    docType: "declarations",
    section: "home",
    carrier: "Foremost Insurance Company",
    policyNumber,
    policyForm,
    packageTier,
    inceptionDate,
    effectiveDate,
    policyTerm,
    occupancy,
    address,
    ratingState,
    ratingCounty,
    territory,
    fireProtectionClass,
    yearBuilt,
    construction,
    deductible,
    coverages,
    specialtyCoverages,
    exclusions,
    discounts,
    discountsTotal,
    taxesFees: taxesFees ? `$${taxesFees}` : "$0.00",
    endorsementCodes,
    annualPremiumNum: annualNum,
    annualPremium: annualNum ? formatMoney(annualNum) : ""
  };
}

// ─── 3. MAIN DETECTOR ───────────────────────────────────────────────────────
function parseGenericPolicyDocument(rawText, section) {
  const oneLine = rawText.replace(/\r/g, "\n").replace(/\s+/g, " ").trim();
  const policyNumber = extractLabeledValue(
    oneLine,
    ["POLICY(?:\\s+NUMBER)?", "POLICY\\s*(?:NO|#)", "QUOTE(?:\\s+NUMBER)?"],
    "[A-Z0-9][A-Z0-9-]{4,}"
  );
  const carrier = extractLabeledValue(
    oneLine,
    ["CARRIER", "INSURANCE\\s+COMPANY", "COMPANY"],
    "[A-Z][A-Z0-9&.,' -]{2,60}?(?=\\s+(?:POLICY(?:\\s+NUMBER)?|QUOTE(?:\\s+NUMBER)?|EFFECTIVE|INCEPTION|TERM|ADDRESS|PREMISES|STATE|GARAGING)\\b)"
  ) || (/Foremost/i.test(oneLine) ? "Foremost Insurance Company" : "");
  const term = extractLabeledValue(
    oneLine,
    ["POLICY\\s+TERM", "POLICY\\s+PERIOD", "TERM"],
    "\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}\\s*(?:-|TO)\\s*\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}"
  );
  const effectiveDate = extractLabeledValue(
    oneLine,
    ["EFFECTIVE(?:\\s+DATE)?", "INCEPTION(?:\\s+DATE)?"],
    "\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}"
  );
  const dueDate = extractLabeledValue(
    oneLine,
    ["DUE\\s+DATE", "NEXT\\s+(?:PAYMENT\\s+)?DUE(?:\\s+DATE)?", "PAYMENT\\s+DUE"],
    "\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}"
  );
  const premium = extractLabeledValue(
    oneLine,
    ["TOTAL\\s+(?:ANNUAL\\s+)?(?:POLICY\\s+)?PREMIUM", "ANNUAL\\s+PREMIUM", "TOTAL\\s+PREMIUM"],
    "\\$?[\\d,]+(?:\\.\\d{2})?"
  );
  const monthlyPremium = extractLabeledValue(
    oneLine,
    ["MONTHLY\\s+(?:PREMIUM|PAYMENT)", "INSTALLMENT\\s+(?:AMOUNT|PREMIUM)", "CURRENT\\s+AMOUNT\\s+DUE"],
    "\\$?[\\d,]+(?:\\.\\d{2})?"
  );

  if (section === "auto") {
    return {
      docType: "declarations",
      section,
      carrier,
      policyNumber,
      term,
      state: extractLabeledValue(oneLine, ["STATE", "GARAGING\\s+STATE"], "[A-Z]{2}") || "",
      garagingZip: extractLabeledValue(oneLine, ["GARAGING\\s+ZIP(?:\\s+CODE)?", "ZIP(?:\\s+CODE)?"], "\\d{5}(?:-\\d{4})?") || "",
      totalPremium: premium,
      monthlyApprox: monthlyPremium,
      dueDate
    };
  }

  if (section === "life") {
    return {
      docType: "declarations",
      section,
      carrier,
      policyNumber,
      term,
      effectiveDate,
      deathBenefit: extractLabeledValue(
        oneLine,
        ["DEATH\\s+BENEFIT", "FACE\\s+(?:AMOUNT|VALUE)", "AMOUNT\\s+OF\\s+INSURANCE"],
        "\\$?[\\d,]+(?:\\.\\d{2})?"
      ),
      monthlyApprox: monthlyPremium,
      annualPremium: premium,
      dueDate
    };
  }

  return {
    docType: "declarations",
    section: "home",
    carrier,
    policyNumber,
    policyTerm: term,
    effectiveDate,
    address: extractLabeledValue(
      oneLine,
      ["DWELLING\\s+ADDRESS", "PROPERTY\\s+ADDRESS", "RISK\\s+ADDRESS", "INSURED\\s+LOCATION", "PREMISES\\s+ADDRESS"],
      "\\d+\\s+[A-Z0-9.' -]+?,\\s*[A-Z.' -]+?,\\s*[A-Z]{2}\\s*\\d{5}(?:-\\d{4})?"
    ),
    annualPremium: premium,
    annualPremiumNum: cleanMoney(premium),
    monthlyApprox: monthlyPremium,
    monthlyNum: cleanMoney(monthlyPremium),
    dueDate,
    coverages: []
  };
}

function parseForemostDocument(rawText, sectionHint = "home") {
  if (/ForemostSTAR Policy|Current Payment Information|Total Policy Cost/i.test(rawText)) {
    return parseForemostBilling(rawText, sectionHint);
  }

  const parsed = sectionHint === "home"
    ? parseForemostHomeDoc(rawText)
    : parseGenericPolicyDocument(rawText, sectionHint);

  if (
    parsed.policyNumber ||
    parsed.address ||
    parsed.deathBenefit ||
    parsed.totalPremium ||
    parsed.annualPremiumNum ||
    parsed.coverages?.length
  ) {
    return parsed;
  }

  return parseGenericPolicyDocument(rawText, sectionHint);
}

// ─── 4. RECALCULATE TOTALS, DUE DATES & AI CHAT KNOWLEDGE ───────────────────
function recalculateClientTotals(cd) {
  cd.profile = cd.profile || {};
  cd.profile.sections = cd.profile.sections || {
    auto: { label: "Auto", icon: "fa-car", percent: 0, statusText: "No information on file" },
    home: { label: "Home", icon: "fa-house", percent: 0, statusText: "No information on file" },
    life: { label: "Life", icon: "fa-heart-pulse", percent: 0, statusText: "No information on file" }
  };
  cd.policies = cd.policies || {};
  cd.policies.homes = Array.isArray(cd.policies.homes) ? cd.policies.homes : [];
  cd.policies.lifes = Array.isArray(cd.policies.lifes) ? cd.policies.lifes : [];

  // Sync primary home -> legacy cd.policies.home
  const primaryHome = cd.policies.homes.find(h => /primary/i.test(h.occupancy)) || cd.policies.homes[0];
  if (primaryHome) {
    cd.policies.home = { ...cd.policies.home, ...primaryHome };
    if (!cd.profile.address && primaryHome.address) {
      cd.profile.address = primaryHome.address;
      cd.policies.garagingAddress = primaryHome.address;
    }
    cd.profile.sections.home.percent = 100;
    cd.profile.sections.home.statusText =
      cd.policies.homes.length > 1
        ? `${cd.policies.homes.length} properties on file`
        : "Declaration page on file";
  } else {
    cd.policies.home = createEmptyHomeSlot(1);
    cd.profile.sections.home.percent = 0;
    cd.profile.sections.home.statusText = "No information on file";
  }

  // Sync primary life -> legacy cd.policies.life
  const primaryLife = cd.policies.lifes[0];
  if (primaryLife && (primaryLife.carrier || primaryLife.policyNumber || primaryLife.deathBenefit)) {
    cd.policies.life = { ...cd.policies.life, ...primaryLife };
    cd.profile.sections.life.percent = 100;
    cd.profile.sections.life.statusText = "Policy on file";
  } else if (!cd.policies.life?.policyNumber && !cd.policies.life?.carrier) {
    cd.profile.sections.life.percent = 0;
    cd.profile.sections.life.statusText = "No information on file";
  }

  // Auto status
  const autoPol = cd.policies.auto || {};
  if (autoPol.carrier || autoPol.policyNumber || (autoPol.vehicles && autoPol.vehicles.length)) {
    cd.profile.sections.auto.percent = 100;
    cd.profile.sections.auto.statusText = "Policy on file";
  } else {
    cd.profile.sections.auto.percent = 0;
    cd.profile.sections.auto.statusText = "No information on file";
  }

  // Add up monthly & annual premiums across Auto + all Homes + all Life policies
  const autoMonthly = cleanMoney(autoPol.monthlyApprox) || (cleanMoney(autoPol.totalPremium) / 12);
  const homesMonthly = cd.policies.homes.reduce(
    (sum, h) => sum + (cleanMoney(h.monthlyNum) || cleanMoney(h.monthlyApprox) || (cleanMoney(h.annualPremiumNum) / 12)),
    0
  );
  const lifesMonthly = cd.policies.lifes.reduce(
    (sum, l) => sum + (cleanMoney(l.monthlyNum) || cleanMoney(l.monthlyApprox) || (cleanMoney(l.annualPremiumNum) / 12)),
    0
  );

  const totalMonthly = autoMonthly + homesMonthly + lifesMonthly;
  cd.profile.approxMonthly = Number(totalMonthly.toFixed(2));

  const homesAnnual = cd.policies.homes.reduce(
    (sum, h) => sum + (cleanMoney(h.annualPremiumNum) || cleanMoney(h.annualPremium)),
    0
  );

  // Sync Due Dates (Auto, Home, Life)
  const homeDue = cd.policies.homes.map(h => h.dueDate).filter(Boolean).join(" / ");
  const lifeDue = cd.policies.lifes.map(l => l.dueDate).filter(Boolean).join(" / ");
  cd.profile.dueDates = [
    { line: "Auto", day: autoPol.dueDate || "" },
    { line: "Home", day: homeDue || "" },
    { line: "Life", day: lifeDue || "" }
  ];

  cd.billing = {
    ...(cd.billing || {}),
    annualPremium: homesAnnual ? formatMoney(homesAnnual) : (cd.billing?.annualPremium || ""),
    paymentMethod: primaryHome?.paymentMethod || cd.billing?.paymentMethod || "",
    regularInstallmentAmount: totalMonthly ? formatMoney(totalMonthly) : "",
    schedule: cd.policies.homes.map(h => ({
      dueDate: h.dueDate || "See Policy",
      amount: h.monthlyApprox || h.annualPremium || "—",
      note: `${h.occupancy || "Property"} — ${h.address || h.policyNumber}`
    }))
  };

  // Rebuild plain-English policyKnowledge for Groq chat
  const blocks = [];

  if (autoPol.carrier || autoPol.policyNumber || autoPol.vehicles?.length) {
    const vehText = (autoPol.vehicles || [])
      .map(v => `${v.year} ${v.make} ${v.model} (VIN: ${v.vin || "—"}, Rideshare: ${v.rideshare || "No"})`)
      .join("; ");
    blocks.push(
      `[AUTO — ${autoPol.carrier || "Auto Policy"} #${autoPol.policyNumber || "—"}]\n` +
      `Term: ${autoPol.term || "—"} | Premium: ${autoPol.totalPremium || autoPol.monthlyApprox || "—"} | Due: ${autoPol.dueDate || "—"}\n` +
      (vehText ? `Vehicles: ${vehText}` : "")
    );
  }

  cd.policies.homes.forEach(h => {
    const covText = (h.coverages || []).map(c => `${c.name}: ${c.limit} (Ded: ${c.deductible})`).join("; ");
    const mobileText = h.mobileManufacturer || h.mobileModelNumber
      ? `Mobile Home: ${h.mobileManufacturer || ""} Model ${h.mobileModelNumber || ""} (VIN/Serial: ${h.mobileSerialVin || "—"}, HUD: ${h.mobileHudTag || "—"})`
      : "";
    blocks.push(
      `[HOME (${h.occupancy || "Primary"}) — ${h.address || h.policyNumber}]\n` +
      `Carrier: ${h.carrier} | Policy/Quote #: ${h.policyNumber} | Form: ${h.policyForm || "—"} | Term: ${h.term}\n` +
      `Annual: ${h.annualPremium || "—"} | Monthly: ${h.monthlyApprox || "—"} | Due: ${h.dueDate || "—"} | Method: ${h.paymentMethod || "—"}\n` +
      (mobileText ? `${mobileText}\n` : "") +
      (covText ? `Coverages: ${covText}` : "")
    );
  });

  cd.policies.lifes.forEach(l => {
    blocks.push(
      `[LIFE (${l.policyType || "Life"}) — ${l.carrier || "Policy"} #${l.policyNumber || "—"}]\n` +
      `Death Benefit: ${l.deathBenefit || "—"} | Monthly: ${l.monthlyApprox || "—"} | Due: ${l.dueDate || "—"} | Cash Value: ${l.cashValue || "N/A"} | Borrowable: ${l.borrowAmount || "N/A"}`
    );
  });

  cd.policyKnowledge = blocks.join("\n\n");
  return cd;
}

// ─── 5. MERGE UPLOADED FILE INTO CLIENT DATA ────────────────────────────────
function mergeForemostIntoClient(clientData, parsed, fileMeta = {}) {
  const cd = JSON.parse(JSON.stringify(clientData || {}));
  const section = ["auto", "home", "life"].includes(fileMeta.section) ? fileMeta.section : "home";

  cd.uploadedFiles = Array.isArray(cd.uploadedFiles) ? cd.uploadedFiles : [];
  cd.policies = cd.policies || {};
  cd.policies.homes = Array.isArray(cd.policies.homes) ? cd.policies.homes : [];
  cd.policies.lifes = Array.isArray(cd.policies.lifes) ? cd.policies.lifes : [];

  cd.uploadedFiles.push({
    id: fileMeta.id || `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    section,
    fileName: fileMeta.fileName || "Uploaded Document",
    docType: parsed.docType || "declarations",
    policyNumber: parsed.policyNumber || "",
    address: parsed.address || "",
    uploadedAt: new Date().toISOString()
  });

  if (section === "home") {
    if (!cd.policies.homes.length && cd.policies.home && cd.policies.home.policyNumber) {
      cd.policies.homes.push({ ...createEmptyHomeSlot(1), ...cd.policies.home });
    }

    const incomingBase = basePolicyNumber(parsed.policyNumber);
    const incomingAddr = normalizeAddress(parsed.address);

    let target = cd.policies.homes.find(h => {
      const hBase = basePolicyNumber(h.policyNumber);
      const hAddr = normalizeAddress(h.address);
      return (incomingBase && hBase && incomingBase === hBase) ||
        (incomingAddr && hAddr && (hAddr.includes(incomingAddr) || incomingAddr.includes(hAddr)));
    });

    if (!target) {
      target = createEmptyHomeSlot(cd.policies.homes.length + 1);
      cd.policies.homes.push(target);
    }

    if (parsed.carrier) target.carrier = parsed.carrier;
    if (parsed.policyNumber) target.policyNumber = parsed.policyNumber;
    if (parsed.policyForm) target.policyForm = parsed.policyForm;
    if (parsed.packageTier) target.packageTier = parsed.packageTier;
    if (parsed.inceptionDate) target.inceptionDate = parsed.inceptionDate;
    if (parsed.effectiveDate) target.effectiveDate = parsed.effectiveDate;
    if (parsed.policyTerm) target.term = parsed.policyTerm;
    if (parsed.occupancy) {
      target.occupancy = parsed.occupancy;
      target.title = /rental/i.test(parsed.occupancy) ? "Landlord / Rental Declarations" : "Homeowners Declarations";
    }
    if (parsed.address && parsed.address.length > (target.address || "").length) {
      target.address = parsed.address;
    }
    if (parsed.ratingState) target.ratingState = parsed.ratingState;
    if (parsed.ratingCounty) target.ratingCounty = parsed.ratingCounty;
    if (parsed.territory) target.territory = parsed.territory;
    if (parsed.fireProtectionClass) target.fireProtectionClass = parsed.fireProtectionClass;
    if (parsed.yearBuilt) target.yearBuilt = parsed.yearBuilt;
    if (parsed.construction) target.construction = parsed.construction;
    if (parsed.annualPremiumNum) {
      target.annualPremiumNum = parsed.annualPremiumNum;
      target.annualPremium = parsed.annualPremium;
    }
    if (parsed.taxesFees) target.taxesFees = parsed.taxesFees;
    if (parsed.discountsTotal) target.discountsTotal = parsed.discountsTotal;

    if (parsed.docType === "declarations") {
      if (parsed.coverages?.length) target.coverages = parsed.coverages;
      if (parsed.specialtyCoverages) target.specialtyCoverages = { ...target.specialtyCoverages, ...parsed.specialtyCoverages };
      if (parsed.exclusions) target.exclusions = { ...target.exclusions, ...parsed.exclusions };
      if (parsed.discounts?.length) target.discounts = parsed.discounts;
      if (parsed.endorsementCodes?.length) target.endorsementCodes = parsed.endorsementCodes;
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
  }

  if (section === "auto") {
    const target = cd.policies.auto || createEmptyAutoSlot();
    if (parsed.carrier) target.carrier = parsed.carrier;
    if (parsed.policyNumber) target.policyNumber = parsed.policyNumber;
    if (parsed.state) target.state = parsed.state;
    if (parsed.garagingZip) target.garagingZip = parsed.garagingZip;
    if (parsed.term) target.term = parsed.term;
    if (parsed.totalPremium) target.totalPremium = parsed.totalPremium;
    if (parsed.monthlyApprox) {
      target.monthlyApprox = parsed.monthlyApprox;
      target.monthlyNum = cleanMoney(parsed.monthlyApprox);
    }
    if (parsed.dueDate) target.dueDate = parsed.dueDate;
    target.percent = 100;
    target.statusLabel = parsed.docType === "billing" ? "Active policy on file" : "Declaration page on file";
    cd.policies.auto = target;
  }

  if (section === "life") {
    const incomingBase = basePolicyNumber(parsed.policyNumber);
    let target = cd.policies.lifes.find(l => incomingBase && basePolicyNumber(l.policyNumber) === incomingBase);
    if (!target) {
      target = createEmptyLifeSlot(cd.policies.lifes.length + 1);
      cd.policies.lifes.push(target);
    }

    if (parsed.carrier) target.carrier = parsed.carrier;
    if (parsed.policyNumber) target.policyNumber = parsed.policyNumber;
    if (parsed.policyType) target.policyType = parsed.policyType;
    if (parsed.term) target.termLength = parsed.term;
    if (parsed.effectiveDate) target.issueDate = parsed.effectiveDate;
    if (parsed.deathBenefit) target.deathBenefit = parsed.deathBenefit;
    if (parsed.monthlyApprox) {
      target.monthlyApprox = parsed.monthlyApprox;
      target.monthlyNum = cleanMoney(parsed.monthlyApprox);
    }
    if (parsed.annualPremium) {
      target.annualPremium = parsed.annualPremium;
      target.annualPremiumNum = cleanMoney(parsed.annualPremium);
    }
    if (parsed.dueDate) target.dueDate = parsed.dueDate;
    target.percent = 100;
    target.statusLabel = "Declaration page on file";
  }

  return recalculateClientTotals(cd);
}

// ─── 6. DELETE UPLOADED FILE + WIPE ITS POLICY DATA ─────────────────────────
function removeUploadedFileFromClient(clientData, fileId) {
  const cd = JSON.parse(JSON.stringify(clientData || {}));
  cd.uploadedFiles = Array.isArray(cd.uploadedFiles) ? cd.uploadedFiles : [];

  const fileIndex = cd.uploadedFiles.findIndex(f => f.id === fileId);
  if (fileIndex === -1) return cd;

  const [removed] = cd.uploadedFiles.splice(fileIndex, 1);
  const section = removed.section || "home";

  if (section === "home") {
    cd.policies = cd.policies || {};
    cd.policies.homes = Array.isArray(cd.policies.homes) ? cd.policies.homes : [];

    const remBase = basePolicyNumber(removed.policyNumber);
    const remAddr = normalizeAddress(removed.address);

    const matchesRemoved = item => {
      const b = basePolicyNumber(item.policyNumber);
      const a = normalizeAddress(item.address);
      return (remBase && b && remBase === b) ||
        (remAddr && a && (a.includes(remAddr) || remAddr.includes(a)));
    };

    const otherFileForSameHome = cd.uploadedFiles.find(
      f => f.section === "home" && matchesRemoved(f)
    );

    const homeIdx = cd.policies.homes.findIndex(matchesRemoved);
    if (homeIdx > -1) {
      if (!otherFileForSameHome) {
        cd.policies.homes.splice(homeIdx, 1);
      } else if (removed.docType === "billing") {
        const h = cd.policies.homes[homeIdx];
        h.monthlyApprox = "";
        h.monthlyNum = 0;
        h.dueDate = "";
        h.paymentMethod = "";
        h.outstandingBalance = "";
        h.totalPaid = "";
      } else if (removed.docType === "declarations") {
        const h = cd.policies.homes[homeIdx];
        h.coverages = [];
        h.specialtyCoverages = {};
        h.discounts = [];
        h.endorsementCodes = [];
      }
    }
  } else if (section === "auto") {
    const remainingAuto = cd.uploadedFiles.some(f => f.section === "auto");
    if (!remainingAuto) {
      cd.policies.auto = createEmptyAutoSlot();
    }
  } else if (section === "life") {
    const remainingLife = cd.uploadedFiles.some(f => f.section === "life");
    if (!remainingLife) {
      cd.policies.lifes = [];
      cd.policies.life = createEmptyLifeSlot(1);
    }
  }

  return recalculateClientTotals(cd);
}

module.exports = {
  parseForemostDocument,
  mergeForemostIntoClient,
  removeUploadedFileFromClient,
  recalculateClientTotals
};