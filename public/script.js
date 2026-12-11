// ==========================================
// 1. APP STATE (Holds current client data)
// ==========================================
const state = {
  homeProperties: [createEmptyHome("Primary")],
  activeHomeIndex: 0,
  homeFiles: [],

  autoVehicles: [createEmptyVehicle()],
  autoDrivers: [createEmptyDriver()],
  autoFiles: [],

  lifePolicies: [createEmptyLife("Policy 1")],
  activeLifeIndex: 0,
  lifeFiles: []
};

function createEmptyHome(label) {
  return { label, data: {} };
}

function createEmptyVehicle() {
  return {
    year: "", make: "", model: "", vin: "", rideshare: "No",
    coverages: {
      biPd: { limit: "", premium: "" }, pip: { limit: "", premium: "" },
      um: { limit: "", premium: "" }, uim: { limit: "", premium: "" },
      medical: { limit: "", premium: "" }, otc: { limit: "", premium: "" },
      col: { limit: "", premium: "" }, rental: { limit: "", premium: "" },
      towing: { limit: "", premium: "" }, other: { limit: "", premium: "" }
    },
    vehiclePremiumTotal: ""
  };
}

function createEmptyDriver() {
  return { name: "", dob: "", genderMarital: "", licenseNumber: "", violations: [] };
}

function createEmptyLife(label) {
  return { label, data: {} };
}

// ==========================================
// 2. INITIALIZE ON PAGE LOAD
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  renderHomeSwitcher();
  renderAutoVehicles();
  renderAutoDrivers();
  renderLifeSwitcher();
  toggleMobileHomeSection();
  toggleLifeTypeSections();
  togglePriorCarrierOther();
});

// ==========================================
// 3. TOP BAR & TAB SWITCHING
// ==========================================
function switchTab(tabName, btn) {
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".tabs button").forEach(b => b.classList.remove("active"));
  document.getElementById(`tab-${tabName}`).classList.add("active");
  if (btn) btn.classList.add("active");
}

function openCustomerDashboard() {
  const clientSelect = document.getElementById("client-switcher");
  const clientId = clientSelect ? clientSelect.value : "default";
  window.open(`index.html?client=${encodeURIComponent(clientId)}`, "_blank");
}

// ==========================================
// 4. REAL GPT UPLOAD & DOUBLE-CHECK DELETE
// ==========================================
async function uploadAndExtract(tabName) {
  const fileInput = document.getElementById(`file-${tabName}`);
  const statusEl = document.getElementById(`status-${tabName}`);

  if (!fileInput.files[0]) {
    alert(`Please choose a ${tabName.toUpperCase()} PDF file first.`);
    return;
  }

  const file = fileInput.files[0];
  statusEl.textContent = `Extracting ${file.name} with GPT...`;

  const formData = new FormData();
  formData.append("file", file);

  try {
    const res = await fetch(`/api/extract/${tabName}`, {
      method: "POST",
      body: formData
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || "Extraction failed.");

    // Save file name to list
    state[`${tabName}Files`].push(file.name);
    renderFileList(tabName);

    // Push JSON into the right tab
    if (tabName === "home") populateHomeTab(result.data);
    if (tabName === "auto") populateAutoTab(result.data);
    if (tabName === "life") populateLifeTab(result.data);

    statusEl.textContent = `Done! Extracted data from ${file.name}.`;
    fileInput.value = "";
  } catch (err) {
    console.error(err);
    statusEl.innerHTML = `<span style="color:#dc2626;">Error: ${err.message}</span>`;
  }
}

function renderFileList(tabName) {
  const listEl = document.getElementById(`filelist-${tabName}`);
  const files = state[`${tabName}Files`];

  if (!files.length) {
    listEl.innerHTML = "<span class='muted'>No files uploaded yet.</span>";
    return;
  }

  listEl.innerHTML = files
    .map((name, i) => `
      <div class="file-row">
        <span>${name}</span>
        <button type="button" class="btn-danger" onclick="deleteUploadedFile('${tabName}', ${i})">Delete</button>
      </div>
    `)
    .join("");
}

function deleteUploadedFile(tabName, index) {
  if (!confirm(`Delete this ${tabName.toUpperCase()} file and wipe its extracted data?`)) return;
  if (!confirm(`Are you 100% sure? All ${tabName.toUpperCase()} fields on this tab will be cleared.`)) return;

  state[`${tabName}Files`].splice(index, 1);
  renderFileList(tabName);
  document.getElementById(`status-${tabName}`).textContent = "";

  // Wipe fields in that tab
  const panel = document.getElementById(`tab-${tabName}`);
  panel.querySelectorAll("input, select, textarea").forEach(el => {
    if (el.type === "file") return;
    if (el.type === "checkbox") el.checked = false;
    else el.value = "";
  });

  if (tabName === "home") {
    state.homeProperties[state.activeHomeIndex].data = {};
    toggleMobileHomeSection();
  }
  if (tabName === "auto") {
    state.autoVehicles = [createEmptyVehicle()];
    state.autoDrivers = [createEmptyDriver()];
    renderAutoVehicles();
    renderAutoDrivers();
    togglePriorCarrierOther();
  }
  if (tabName === "life") {
    state.lifePolicies[state.activeLifeIndex].data = {};
    toggleLifeTypeSections();
  }
}

// ==========================================
// 5. HOME TAB (Property Switcher + Mobile Home + 5 Groups)
// ==========================================
function renderHomeSwitcher() {
  const container = document.getElementById("home-property-switcher");
  if (!container) return;

  container.innerHTML = state.homeProperties
    .map((prop, i) => `
      <button type="button" class="sub-tab ${i === state.activeHomeIndex ? "active" : ""}" onclick="switchHomeProperty(${i})">
        ${prop.label}
      </button>
    `)
    .join("") + `<button type="button" class="btn-add" onclick="addHomeProperty()">+ Add Property</button>`;
}

function switchHomeProperty(index) {
  state.activeHomeIndex = index;
  renderHomeSwitcher();
  populateHomeTab(state.homeProperties[index].data || {});
}

function addHomeProperty() {
  const name = prompt("Property label (e.g., Rental, Vacation Home):", `Property ${state.homeProperties.length + 1}`);
  if (!name) return;
  state.homeProperties.push(createEmptyHome(name));
  switchHomeProperty(state.homeProperties.length - 1);
}

function toggleMobileHomeSection() {
  const typeEl = document.getElementById("home-propertyType");
  const mobileBox = document.getElementById("mobile-home-section");
  if (!typeEl || !mobileBox) return;
  mobileBox.style.display = typeEl.value.toLowerCase().includes("mobile") ? "block" : "none";
}

function populateHomeTab(data) {
  state.homeProperties[state.activeHomeIndex].data = data;

  // 1. Policy & Property Info
  const info = data.policyInfo || {};
  setFields("home-", info, [
    "carrier", "policyNumber", "form", "packageTier", "inceptionDate", "effectiveDate",
    "termDate", "dwellingUse", "propertyType", "address", "ratingState", "county",
    "territory", "fireProtectionClass", "annualPremium", "taxesFees", "totalDiscounts"
  ]);

  // Mobile Home sub-fields
  const mh = info.mobileHome || {};
  setFields("home-mh-", mh, [
    "manufacturer", "modelNumber", "serialVin", "hudTag", "widthSize", "yearManufactured", "tieDownSkirting"
  ]);
  toggleMobileHomeSection();

  // 2. Core Coverages (Limit | Deductible | Premium)
  const core = data.coreCoverages || {};
  const coreKeys = [
    "dwelling", "extendedReplacementCost", "otherStructures", "personalProperty",
    "replacementCostPP", "ppComprehensive", "scheduledPP", "aleLossOfRents",
    "liability", "medicalPayments", "personalInjuryLiability"
  ];
  coreKeys.forEach(k => {
    const row = core[k] || {};
    setVal(`home-cov-${k}-limit`, row.limit);
    setVal(`home-cov-${k}-deductible`, row.deductible);
    setVal(`home-cov-${k}-premium`, row.premium);
  });

  // 3. Specialty & Endorsements
  setFields("home-spec-", data.specialty || {}, [
    "waterBackup", "serviceLine", "equipmentBreakdown", "roofMatching", "marring",
    "earthquakeMasonry", "lossAssessment", "businessPP", "permittedIncidentalBusiness",
    "watercraft", "vehiclesConveyances", "theftConstructionMaterial", "homeSharing",
    "unrelatedNamedInsured", "additionalResidences", "onPremisesStructuresRented"
  ]);

  // 4. Exclusions
  setFields("home-excl-", data.exclusions || {}, ["specificStructure", "trampolineLiability", "animalLiability"]);

  // 5. Discounts (Checkboxes)
  const disc = data.discounts || {};
  [
    "burglarAlarm", "centralFireAlarm", "smokeDetector", "deadbolt", "smartHome",
    "earlyShopping", "insuredFullPay", "insuredAge", "claimsFree", "platinumPackage"
  ].forEach(k => setCheck(`home-disc-${k}`, disc[k]));
}

// ==========================================
// 6. AUTO TAB (Multi-Vehicle, Multi-Driver, Violations, Prior)
// ==========================================
const VIOLATION_TYPES = [
  "Speeding", "Accident / Collision", "Running Red Light / Stop Sign", "Failure to Yield",
  "Improper Lane Change", "Following Too Closely", "Distracted Driving", "Reckless Driving",
  "DUI / DWI", "Driving Suspended / No Insurance", "Other"
];

function renderAutoVehicles() {
  const container = document.getElementById("auto-vehicles-list");
  if (!container) return;

  const covLabels = [
    ["biPd", "BI/PD"], ["pip", "PIP"], ["um", "UM"], ["uim", "UIM"], ["medical", "Medical"],
    ["otc", "OTC"], ["col", "COL"], ["rental", "Rental"], ["towing", "Towing"], ["other", "Other"]
  ];

  container.innerHTML = state.autoVehicles.map((v, i) => `
    <div class="card-block">
      <div class="card-header">
        <strong>Vehicle #${i + 1}</strong>
        ${state.autoVehicles.length > 1 ? `<button type="button" class="btn-danger" onclick="removeAutoVehicle(${i})">Remove</button>` : ""}
      </div>
      <div class="grid-4">
        <div class="field"><label>Year</label><input type="text" value="${esc(v.year)}" onchange="state.autoVehicles[${i}].year=this.value" /></div>
        <div class="field"><label>Make</label><input type="text" value="${esc(v.make)}" onchange="state.autoVehicles[${i}].make=this.value" /></div>
        <div class="field"><label>Model</label><input type="text" value="${esc(v.model)}" onchange="state.autoVehicles[${i}].model=this.value" /></div>
        <div class="field"><label>VIN #</label><input type="text" value="${esc(v.vin)}" onchange="state.autoVehicles[${i}].vin=this.value" /></div>
      </div>
      <div class="grid-2">
        <div class="field">
          <label>Rideshare Use?</label>
          <select onchange="state.autoVehicles[${i}].rideshare=this.value">
            <option value="No" ${v.rideshare !== "Yes" ? "selected" : ""}>No</option>
            <option value="Yes" ${v.rideshare === "Yes" ? "selected" : ""}>Yes</option>
          </select>
        </div>
        <div class="field"><label>Vehicle Premium Total</label><input type="text" value="${esc(v.vehiclePremiumTotal)}" onchange="state.autoVehicles[${i}].vehiclePremiumTotal=this.value" /></div>
      </div>
      <table class="cov-table">
        <thead><tr><th>Coverage</th><th>Limit</th><th>Premium</th></tr></thead>
        <tbody>
          ${covLabels.map(([key, label]) => {
            const c = (v.coverages && v.coverages[key]) || { limit: "", premium: "" };
            return `<tr>
              <td>${label}</td>
              <td><input type="text" value="${esc(c.limit)}" onchange="state.autoVehicles[${i}].coverages.${key}.limit=this.value" /></td>
              <td><input type="text" value="${esc(c.premium)}" onchange="state.autoVehicles[${i}].coverages.${key}.premium=this.value" /></td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
    </div>
  `).join("");
}

function addAutoVehicle() {
  state.autoVehicles.push(createEmptyVehicle());
  renderAutoVehicles();
}

function removeAutoVehicle(index) {
  state.autoVehicles.splice(index, 1);
  renderAutoVehicles();
}

function renderAutoDrivers() {
  const container = document.getElementById("auto-drivers-list");
  if (!container) return;

  container.innerHTML = state.autoDrivers.map((d, di) => `
    <div class="card-block">
      <div class="card-header">
        <strong>Driver #${di + 1}</strong>
        ${state.autoDrivers.length > 1 ? `<button type="button" class="btn-danger" onclick="removeAutoDriver(${di})">Remove</button>` : ""}
      </div>
      <div class="grid-4">
        <div class="field"><label>Name</label><input type="text" value="${esc(d.name)}" onchange="state.autoDrivers[${di}].name=this.value" /></div>
        <div class="field"><label>Date of Birth</label><input type="text" value="${esc(d.dob)}" onchange="state.autoDrivers[${di}].dob=this.value" /></div>
        <div class="field"><label>Gender / Marital</label><input type="text" value="${esc(d.genderMarital)}" onchange="state.autoDrivers[${di}].genderMarital=this.value" /></div>
        <div class="field"><label>Driver License #</label><input type="text" value="${esc(d.licenseNumber)}" onchange="state.autoDrivers[${di}].licenseNumber=this.value" /></div>
      </div>

      <div class="violations-box">
        <div class="card-header">
          <span>Violations / Accidents</span>
          <button type="button" class="btn-add" onclick="addDriverViolation(${di})">+ Add Violation</button>
        </div>
        ${(d.violations || []).map((v, vi) => `
          <div class="grid-4 violation-row">
            <div class="field">
              <label>Type</label>
              <select onchange="state.autoDrivers[${di}].violations[${vi}].type=this.value; renderAutoDrivers();">
                <option value="">-- Select --</option>
                ${VIOLATION_TYPES.map(t => `<option value="${t}" ${v.type === t ? "selected" : ""}>${t}</option>`).join("")}
              </select>
              ${v.type === "Other" ? `<input type="text" placeholder="Specify other..." value="${esc(v.otherText)}" onchange="state.autoDrivers[${di}].violations[${vi}].otherText=this.value" style="margin-top:4px;" />` : ""}
            </div>
            <div class="field">
              <label>Fault</label>
              <select onchange="state.autoDrivers[${di}].violations[${vi}].fault=this.value">
                <option value="">-- Select --</option>
                <option value="At Fault" ${v.fault === "At Fault" ? "selected" : ""}>At Fault</option>
                <option value="Not At Fault" ${v.fault === "Not At Fault" ? "selected" : ""}>Not At Fault</option>
              </select>
            </div>
            <div class="field"><label>Date</label><input type="text" value="${esc(v.date)}" onchange="state.autoDrivers[${di}].violations[${vi}].date=this.value" /></div>
            <div class="field" style="align-self:end;"><button type="button" class="btn-danger" onclick="removeDriverViolation(${di}, ${vi})">Remove</button></div>
          </div>
        `).join("")}
      </div>
    </div>
  `).join("");
}

function addAutoDriver() {
  state.autoDrivers.push(createEmptyDriver());
  renderAutoDrivers();
}

function removeAutoDriver(index) {
  state.autoDrivers.splice(index, 1);
  renderAutoDrivers();
}

function addDriverViolation(driverIndex) {
  state.autoDrivers[driverIndex].violations.push({ type: "", otherText: "", fault: "", date: "" });
  renderAutoDrivers();
}

function removeDriverViolation(driverIndex, violationIndex) {
  state.autoDrivers[driverIndex].violations.splice(violationIndex, 1);
  renderAutoDrivers();
}

function togglePriorCarrierOther() {
  const sel = document.getElementById("auto-prior-priorCarrier");
  const otherBox = document.getElementById("auto-prior-priorCarrierOther");
  if (!sel || !otherBox) return;
  otherBox.style.display = sel.value === "Other" ? "block" : "none";
}

function populateAutoTab(data) {
  setFields("auto-pb-", data.policyBilling || {}, [
    "carrier", "policyNumber", "state", "garagingZip", "policyTerm",
    "payPlan", "totalPremium", "downPayment", "installments", "totalDiscounts"
  ]);

  if (Array.isArray(data.vehicles) && data.vehicles.length) {
    state.autoVehicles = data.vehicles.map(v => ({ ...createEmptyVehicle(), ...v, coverages: { ...createEmptyVehicle().coverages, ...(v.coverages || {}) } }));
  }
  renderAutoVehicles();

  if (Array.isArray(data.drivers) && data.drivers.length) {
    state.autoDrivers = data.drivers.map(d => ({ ...createEmptyDriver(), ...d, violations: d.violations || [] }));
  }
  renderAutoDrivers();

  setFields("auto-prior-", data.priorInsurance || {}, [
    "proofOfPrior", "expirationDate", "previousLimits", "priorCarrier", "priorCarrierOther"
  ]);
  togglePriorCarrierOther();

  const disc = data.discounts || {};
  ["homeowner", "matureSenior", "goodStudent", "antiLockBrakes", "antiTheftDevice", "airBag", "antiTheftRecovery"]
    .forEach(k => setCheck(`auto-disc-${k}`, disc[k]));
}

// ==========================================
// 7. LIFE TAB (Multi-Policy + Dynamic Term / IUL / Whole)
// ==========================================
function renderLifeSwitcher() {
  const container = document.getElementById("life-policy-switcher");
  if (!container) return;

  container.innerHTML = state.lifePolicies
    .map((pol, i) => `
      <button type="button" class="sub-tab ${i === state.activeLifeIndex ? "active" : ""}" onclick="switchLifePolicy(${i})">
        ${pol.label}
      </button>
    `)
    .join("") + `<button type="button" class="btn-add" onclick="addLifePolicy()">+ Add Life Policy</button>`;
}

function switchLifePolicy(index) {
  state.activeLifeIndex = index;
  renderLifeSwitcher();
  populateLifeTab(state.lifePolicies[index].data || {});
}

function addLifePolicy() {
  const name = prompt("Life policy label (e.g., Term 20yr, Whole Life):", `Policy ${state.lifePolicies.length + 1}`);
  if (!name) return;
  state.lifePolicies.push(createEmptyLife(name));
  switchLifePolicy(state.lifePolicies.length - 1);
}

function toggleLifeTypeSections() {
  const type = document.getElementById("life-core-policyType")?.value || "";
  document.getElementById("life-section-term").style.display = type === "Term" ? "block" : "none";
  document.getElementById("life-section-universal").style.display = type === "Universal Life / IUL" ? "block" : "none";
  document.getElementById("life-section-whole").style.display = type === "Whole Life" ? "block" : "none";
}

function populateLifeTab(data) {
  state.lifePolicies[state.activeLifeIndex].data = data;

  setFields("life-core-", data.core || {}, [
    "policyType", "carrier", "policyNumber", "issueAge", "rateClass",
    "deathBenefit", "premiumOutlay", "dueDate", "beneficiaries", "livingBenefitRiders"
  ]);
  toggleLifeTypeSections();

  setFields("life-term-", data.term || {}, [
    "termLength", "guaranteedLevelPremium", "postTermRenewalRate", "convertible", "conversionDeadline"
  ]);
  setFields("life-iul-", data.universal || {}, [
    "currentPolicyValue", "cashSurrenderValue", "availableLoanAmount", "interestIrr", "floorCap", "netPremiumOutlay"
  ]);
  setFields("life-whole-", data.whole || {}, [
    "cashValue", "cashSurrenderValue", "availableLoanAmount", "currentAnnualDividend",
    "dividendOption", "cumulativePremiumOutlay", "paidUpStatus"
  ]);
}

// ==========================================
// 8. SMALL HELPERS
// ==========================================
function setVal(id, value) {
  const el = document.getElementById(id);
  if (el) el.value = value ?? "";
}

function setCheck(id, value) {
  const el = document.getElementById(id);
  if (el) el.checked = Boolean(value);
}

function setFields(prefix, obj, keys) {
  keys.forEach(k => setVal(`${prefix}${k}`, obj[k]));
}

function esc(str) {
  return String(str ?? "").replace(/"/g, "&quot;");
}