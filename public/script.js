// ==========================================
// 1. APP STATE
// ==========================================
const state = {
  clients: [
    { id: "client-1", name: "Sample Client", email: "", phone: "", billingStatus: "", saved: false, data: {} }
  ],
  activeClientId: "client-1",
  homeProperties: [createEmptyHome("Primary")],
  activeHomeIndex: 0,
  homeFiles: [],

  autoVehicles: [createEmptyVehicle()],
  autoDrivers: [createEmptyDriver()],
  autoFiles: [],

  lifePolicies: [createEmptyLife("Policy 1")],
  activeLifeIndex: 0,
  lifeFiles: [],

  billingPolicies: [createEmptyBilling("Billing 1")],
  activeBillingIndex: 0,
  billingFiles: []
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

function createEmptyBilling(label) {
  return { label, data: {} };
}

// ==========================================
// 2. INIT
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  renderHomeSwitcher();
  renderAutoVehicles();
  renderAutoDrivers();
  renderLifeSwitcher();
  renderClientSwitcher();
  renderBillingSwitcher();
  toggleMobileHomeSection();
  toggleLifeTypeSections();
  togglePriorCarrierOther();
});

// ==========================================
// 3. TABS & DASHBOARD
// ==========================================
function switchTab(tabName, btn) {
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".tabs button").forEach(b => b.classList.remove("active"));
  document.getElementById(`tab-${tabName}`).classList.add("active");
  if (btn) btn.classList.add("active");
}

function openCustomerDashboard() {
  const clientSelect = document.getElementById("client-switcher");
  const clientId = clientSelect ? clientSelect.value : "client-1";
  window.open(`dashboard.html?client=${encodeURIComponent(clientId)}`, "_blank");
}

function getActiveClient() {
  return state.clients.find(c => c.id === state.activeClientId) || state.clients[0];
}

function renderClientSwitcher() {
  const sel = document.getElementById("client-switcher");
  if (!sel) return;
  sel.innerHTML = state.clients
    .map(c => `<option value="${c.id}" ${c.id === state.activeClientId ? "selected" : ""}>${c.name}${c.email ? ` (${c.email})` : ""}</option>`)
    .join("");

  const active = getActiveClient();
  setVal("client-name", active.name);
  setVal("client-email", active.email);
  setVal("client-phone", active.phone);
  setVal("client-billingStatus", active.billingStatus);
  updateTempEmailButton(active.saved);
}

function updateTempEmailButton(isSaved) {
  const btn = document.getElementById("btn-send-temp-email");
  if (!btn) return;
  btn.disabled = !isSaved;
  btn.style.opacity = isSaved ? "1" : "0.5";
  btn.title = isSaved ? "Send temporary login email to client" : "Save the client file first";
}

function addNewClient() {
  const name = prompt("Client Full Name:");
  if (!name || !name.trim()) return;

  const email = prompt("Client Email Address:");
  if (!email || !email.trim()) return;

  const newClient = {
    id: "client-" + Date.now(),
    name: name.trim(),
    email: email.trim(),
    phone: "",
    billingStatus: "",
    saved: false,
    data: {}
  };

  state.clients.push(newClient);
  state.activeClientId = newClient.id;
  renderClientSwitcher();
  setAdminStatus(`Added ${newClient.name}. Upload/edit their files, then click "Save Client File".`);
}

function switchClient(clientId) {
  state.activeClientId = clientId;
  renderClientSwitcher();
  setAdminStatus("");
}

function setAdminStatus(msg, isError = false) {
  const el = document.getElementById("admin-action-status");
  if (!el) return;
  el.style.color = isError ? "#dc2626" : "#059669";
  el.textContent = msg;
}

async function saveClientFile() {
  const client = getActiveClient();
  client.name = document.getElementById("client-name").value.trim();
  client.email = document.getElementById("client-email").value.trim();
  client.phone = document.getElementById("client-phone").value.trim();
  client.billingStatus = document.getElementById("client-billingStatus").value.trim();

  if (!client.name || !client.email) {
    setAdminStatus("Client Name and Email are required before saving.", true);
    return;
  }

  // Snapshot current admin data for this client
  client.data = {
    homeProperties: state.homeProperties,
    autoVehicles: state.autoVehicles,
    autoDrivers: state.autoDrivers,
    lifePolicies: state.lifePolicies,
    billingPolicies: state.billingPolicies,
    quotes: collectQuotesFromDOM()
  };

  setAdminStatus(`Saving ${client.name}'s file...`);

  try {
    const token = localStorage.getItem("az_token") || "";
    const res = await fetch("/api/admin/clients/save", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify(client)
    });

    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.error || "Failed to save client file.");

    client.saved = true;
    renderClientSwitcher();
    setAdminStatus(`Saved ${client.name}'s file. You can now click "Send Temp Email".`);
  } catch (err) {
    console.error(err);
    setAdminStatus(`Save error: ${err.message}`, true);
  }
}

async function sendTempLoginEmail() {
  const client = getActiveClient();
  if (!client.saved) {
    setAdminStatus("Save the client file first before sending a temp email.", true);
    return;
  }
  if (!client.email) {
    setAdminStatus("Client email is missing.", true);
    return;
  }

  const btn = document.getElementById("btn-send-temp-email");
  btn.disabled = true;
  btn.textContent = "Sending...";
  setAdminStatus(`Sending temporary login email to ${client.email}...`);

  try {
    const token = localStorage.getItem("az_token") || "";
    const res = await fetch("/api/auth/admin-send-temp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({
        clientId: client.id,
        fullName: client.name,
        email: client.email
      })
    });

    const result = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(result.error || "Failed to send temp email.");

    setAdminStatus(result.message || `Temp login email sent to ${client.email}.`);
  } catch (err) {
    console.error(err);
    setAdminStatus(`Email error: ${err.message}`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = "Send Temp Email";
  }
}

// ==========================================
// 4. UPLOAD & EXTRACT
// ==========================================
async function uploadAndExtract(tabName) {
  const fileInput = document.getElementById(`file-${tabName}`);
  const statusEl = document.getElementById(`status-${tabName}`);

  if (!fileInput.files[0]) {
    alert(`Choose a ${tabName.toUpperCase()} PDF file first.`);
    return;
  }

  const file = fileInput.files[0];
  statusEl.textContent = `Extracting ${file.name}...`;

  const formData = new FormData();
  formData.append("file", file);

  try {
    const res = await fetch(`/api/extract/${tabName}`, {
      method: "POST",
      body: formData
    });

    const result = await res.json();
    if (!res.ok) throw new Error(result.error || "Extraction failed.");

    // Unwrap if Groq wrapped the response in { data: ... } or { home/auto/life: ... }
    let payload = result.data ?? result;
    const wrapped = pick(payload, tabName);
    if (wrapped && typeof wrapped === "object" && !Array.isArray(wrapped)) {
      payload = wrapped;
    }

    state[`${tabName}Files`].push(file.name);
    renderFileList(tabName);

    if (tabName === "home") populateHomeTab(payload);
    if (tabName === "auto") populateAutoTab(payload);
    if (tabName === "life") populateLifeTab(payload);
    if (tabName === "billing") populateBillingTab(payload);

    statusEl.textContent = `Extracted ${file.name}.`;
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
  if (tabName === "billing") {
    state.billingPolicies[state.activeBillingIndex].data = {};
  }
}

// ==========================================
// 5. HOME TAB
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
  if (!data || typeof data !== "object") return;
  state.homeProperties[state.activeHomeIndex].data = data;

  const info = pick(data, "policyInfo") || data;
  setFields("home-", info, [
    "carrier", "policyNumber", "form", "packageTier", "inceptionDate", "effectiveDate",
    "termDate", "dwellingUse", "propertyType", "address", "ratingState", "county",
    "territory", "fireProtectionClass", "annualPremium", "taxesFees", "totalDiscounts"
  ]);

  const mh = pick(info, "mobileHome") || pick(data, "mobileHome") || {};
  setFields("home-mh-", mh, [
    "manufacturer", "modelNumber", "serialVin", "hudTag", "widthSize", "yearManufactured", "tieDownSkirting"
  ]);
  toggleMobileHomeSection();

  const core = pick(data, "coreCoverages") || data;
  const coreKeys = [
    "dwelling", "extendedReplacementCost", "otherStructures", "personalProperty",
    "replacementCostPP", "ppComprehensive", "scheduledPP", "aleLossOfRents",
    "liability", "medicalPayments", "personalInjuryLiability"
  ];
  coreKeys.forEach(k => {
    const row = pick(core, k) || {};
    if (typeof row === "object") {
      setVal(`home-cov-${k}-limit`, pick(row, "limit"));
      setVal(`home-cov-${k}-deductible`, pick(row, "deductible"));
      setVal(`home-cov-${k}-premium`, pick(row, "premium"));
    } else {
      setVal(`home-cov-${k}-limit`, row);
    }
  });

  const spec = pick(data, "specialty") || data;
  setFields("home-spec-", spec, [
    "waterBackup", "serviceLine", "equipmentBreakdown", "roofMatching", "marring",
    "earthquakeMasonry", "lossAssessment", "businessPP", "permittedIncidentalBusiness",
    "watercraft", "vehiclesConveyances", "theftConstructionMaterial", "homeSharing",
    "unrelatedNamedInsured", "additionalResidences", "onPremisesStructuresRented"
  ]);

  const excl = pick(data, "exclusions") || data;
  setFields("home-excl-", excl, ["specificStructure", "trampolineLiability", "animalLiability"]);

  const disc = pick(data, "discounts") || data;
  [
    "burglarAlarm", "centralFireAlarm", "smokeDetector", "deadbolt", "smartHome",
    "earlyShopping", "insuredFullPay", "insuredAge", "claimsFree", "platinumPackage"
  ].forEach(k => setCheck(`home-disc-${k}`, pick(disc, k)));
}

// ==========================================
// 6. AUTO TAB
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
  if (!data || typeof data !== "object") return;

  const pb = pick(data, "policyBilling") || data;
  setFields("auto-pb-", pb, [
    "carrier", "policyNumber", "state", "garagingZip", "policyTerm",
    "payPlan", "totalPremium", "downPayment", "installments", "totalDiscounts"
  ]);

  const vehicles = pick(data, "vehicles");
  if (Array.isArray(vehicles) && vehicles.length) {
    state.autoVehicles = vehicles.map(v => {
      const base = createEmptyVehicle();
      const rawCov = pick(v, "coverages") || {};
      const mappedCov = {};
      Object.keys(base.coverages).forEach(k => {
        const c = pick(rawCov, k) || {};
        mappedCov[k] = typeof c === "object"
          ? { limit: pick(c, "limit") ?? "", premium: pick(c, "premium") ?? "" }
          : { limit: c, premium: "" };
      });
      return {
        year: pick(v, "year") ?? "",
        make: pick(v, "make") ?? "",
        model: pick(v, "model") ?? "",
        vin: pick(v, "vin") ?? "",
        rideshare: pick(v, "rideshare") || "No",
        vehiclePremiumTotal: pick(v, "vehiclePremiumTotal") ?? "",
        coverages: mappedCov
      };
    });
  }
  renderAutoVehicles();

  const drivers = pick(data, "drivers");
  if (Array.isArray(drivers) && drivers.length) {
    state.autoDrivers = drivers.map(d => ({
      name: pick(d, "name") ?? "",
      dob: pick(d, "dob") ?? "",
      genderMarital: pick(d, "genderMarital") ?? "",
      licenseNumber: pick(d, "licenseNumber") ?? "",
      violations: Array.isArray(pick(d, "violations")) ? pick(d, "violations") : []
    }));
  }
  renderAutoDrivers();

  const prior = pick(data, "priorInsurance") || data;
  setFields("auto-prior-", prior, [
    "proofOfPrior", "expirationDate", "previousLimits", "priorCarrier", "priorCarrierOther"
  ]);
  togglePriorCarrierOther();

  const disc = pick(data, "discounts") || data;
  ["homeowner", "matureSenior", "goodStudent", "antiLockBrakes", "antiTheftDevice", "airBag", "antiTheftRecovery"]
    .forEach(k => setCheck(`auto-disc-${k}`, pick(disc, k)));
}

// ==========================================
// 7. LIFE TAB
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
  if (!data || typeof data !== "object") return;
  state.lifePolicies[state.activeLifeIndex].data = data;

  const core = pick(data, "core") || data;
  setFields("life-core-", core, [
    "policyType", "carrier", "policyNumber", "issueAge", "rateClass",
    "deathBenefit", "premiumOutlay", "dueDate", "beneficiaries", "livingBenefitRiders"
  ]);
  toggleLifeTypeSections();

  setFields("life-term-", pick(data, "term") || data, [
    "termLength", "guaranteedLevelPremium", "postTermRenewalRate", "convertible", "conversionDeadline"
  ]);
  setFields("life-iul-", pick(data, "universal") || data, [
    "currentPolicyValue", "cashSurrenderValue", "availableLoanAmount", "interestIrr", "floorCap", "netPremiumOutlay"
  ]);
  setFields("life-whole-", pick(data, "whole") || data, [
    "cashValue", "cashSurrenderValue", "availableLoanAmount", "currentAnnualDividend",
    "dividendOption", "cumulativePremiumOutlay", "paidUpStatus"
  ]);
}
// ==========================================
// 7B. BILLING TAB
// ==========================================
function renderBillingSwitcher() {
  const container = document.getElementById("billing-policy-switcher");
  if (!container) return;

  container.innerHTML = state.billingPolicies
    .map((pol, i) => `
      <button type="button" class="sub-tab ${i === state.activeBillingIndex ? "active" : ""}" onclick="switchBillingPolicy(${i})">
        ${pol.label}
      </button>
    `)
    .join("") + `<button type="button" class="btn-add" onclick="addBillingPolicy()">+ Add Billing Policy</button>`;
}

function switchBillingPolicy(index) {
  state.activeBillingIndex = index;
  renderBillingSwitcher();
  populateBillingTab(state.billingPolicies[index].data || {});
}

function addBillingPolicy() {
  const name = prompt("Billing policy label (e.g., Home Billing, Auto Billing):", `Billing ${state.billingPolicies.length + 1}`);
  if (!name) return;
  state.billingPolicies.push(createEmptyBilling(name));
  switchBillingPolicy(state.billingPolicies.length - 1);
}

function populateBillingTab(data) {
  if (!data || typeof data !== "object") return;
  state.billingPolicies[state.activeBillingIndex].data = data;

  const acc = pick(data, "account") || data;
  setFields("billing-acc-", acc, [
    "carrier", "policyNumber", "policyType", "status",
    "policyTerm", "origInceptionDate", "namedInsured", "address"
  ]);

  const cur = pick(data, "currentPayment") || data;
  setFields("billing-cur-", cur, [
    "currentAmountDue", "currentDueDate", "billingStatus", "payPlan",
    "autoPay", "autoPayMethod", "escrowBilled", "paperlessBilling"
  ]);

  const bal = pick(data, "balances") || data;
  setFields("billing-bal-", bal, [
    "totalPolicyPremium", "taxesSurcharges", "serviceFees", "totalPolicyCost",
    "totalPaidToDate", "outstandingBalance", "lastPaymentReceived", "lastPaymentDate"
  ]);

  const sch = pick(data, "scheduleAlerts") || data;
  setFields("billing-sch-", sch, [
    "nextPaymentAmount", "nextPaymentDate", "pendingPayments",
    "scheduledFutureActivity", "processDate"
  ]);
}
// ==========================================
// 7C. QUOTES TAB (AUTO / HOME / LIFE 3-TIER)
// ==========================================
function switchQuoteLine(line, btn) {
  document.querySelectorAll(".quote-line-panel").forEach(p => p.style.display = "none");
  const target = document.getElementById(`quote-line-${line}`);
  if (target) target.style.display = "block";

  const bar = btn?.parentElement;
  if (bar) {
    bar.querySelectorAll(".sub-tab").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
  }
}

function collectQuotesFromDOM() {
  const readTier = (line, tier, fields) => {
    const obj = {
      recommended: document.getElementById(`quote-${line}-${tier}-recommended`)?.checked || false
    };
    fields.forEach(f => {
      obj[f] = document.getElementById(`quote-${line}-${tier}-${f}`)?.value || "";
    });
    return obj;
  };

  const autoFields = ["plan", "monthly", "downPayment", "termTotal", "biPd", "umUim", "compColl", "rental", "roadside", "medPip", "notes"];
  const homeFields = ["plan", "annualPrice", "dwelling", "deductible", "waterBackup", "notIncluded"];
  const lifeFields = ["plan", "monthly", "deathBenefit", "typeTerm", "livingBenefits", "notes"];

  return {
    auto: ["t1", "t2", "t3"].map(t => readTier("auto", t, autoFields)),
    home: ["t1", "t2", "t3"].map(t => readTier("home", t, homeFields)),
    life: ["t1", "t2", "t3"].map(t => readTier("life", t, lifeFields))
  };
  async function uploadQuoteAndExtract(line) {
  const fileInput = document.getElementById(`file-quote-${line}`);
  const tierSelect = document.getElementById(`tier-quote-${line}`);
  const statusEl = document.getElementById(`status-quote-${line}`);

  if (!fileInput.files[0]) {
    alert(`Choose a ${line.toUpperCase()} quote PDF or screenshot first.`);
    return;
  }

  const file = fileInput.files[0];
  const tier = tierSelect.value;
  statusEl.textContent = `Extracting ${file.name} into ${tier.toUpperCase()}...`;

  const formData = new FormData();
  formData.append("file", file);

  try {
    const res = await fetch(`/api/extract/quote-${line}`, {
      method: "POST",
      body: formData
    });

    const result = await res.json();
    if (!res.ok) throw new Error(result.error || "Quote extraction failed.");

    const data = result.data ?? result;
    const fieldMap = {
      auto: ["plan", "monthly", "downPayment", "termTotal", "biPd", "umUim", "compColl", "rental", "roadside", "medPip", "notes"],
      home: ["plan", "annualPrice", "dwelling", "deductible", "waterBackup", "notIncluded"],
      life: ["plan", "monthly", "deathBenefit", "typeTerm", "livingBenefits", "notes"]
    };

    setFields(`quote-${line}-${tier}-`, data, fieldMap[line]);
    statusEl.textContent = `Loaded ${file.name} into ${tier.toUpperCase()}.`;
    fileInput.value = "";
  } catch (err) {
    console.error(err);
    statusEl.innerHTML = `<span style="color:#dc2626;">Error: ${err.message}</span>`;
  }
}
}
// ==========================================
// 8. SMART KEY MATCHER & DOM HELPERS
// ==========================================
function pick(obj, key) {
  if (!obj || typeof obj !== "object") return undefined;
  if (key in obj) return obj[key];
  const target = key.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const k of Object.keys(obj)) {
    if (k.toLowerCase().replace(/[^a-z0-9]/g, "") === target) {
      return obj[k];
    }
  }
  return undefined;
}

function setVal(id, value) {
  const el = document.getElementById(id);
  if (el && value !== undefined && value !== null) el.value = value;
}

function setCheck(id, value) {
  const el = document.getElementById(id);
  if (el && value !== undefined) el.checked = Boolean(value);
}

function setFields(prefix, obj, keys) {
  keys.forEach(k => setVal(`${prefix}${k}`, pick(obj, k)));
}

function esc(str) {
  return String(str ?? "").replace(/"/g, "&quot;");
}