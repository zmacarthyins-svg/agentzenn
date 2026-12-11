function switchTab(tabName, btn) {
  document.querySelectorAll(".tab-panel").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".tabs button").forEach(b => b.classList.remove("active"));
  document.getElementById(`tab-${tabName}`).classList.add("active");
  btn.classList.add("active");
}

function populateAdminFields(tabName, jsonData) {
  for (const [key, value] of Object.entries(jsonData)) {
    const field = document.getElementById(`${tabName}-${key}`);
    if (!field) continue;
    if (field.type === "checkbox") {
      field.checked = Boolean(value);
    } else {
      field.value = value ?? "";
    }
  }
}

async function runMockExtract(tabName) {
  const fileInput = document.getElementById(`file-${tabName}`);
  const fileList = document.getElementById(`filelist-${tabName}`);

  if (!fileInput.files[0]) {
    alert("Choose a PDF file first.");
    return;
  }

  const file = fileInput.files[0];
  fileList.innerHTML = `Extracting <strong>${file.name}</strong>...`;

  const formData = new FormData();
  formData.append("file", file);

  try {
    const res = await fetch(`/api/extract/${tabName}`, {
      method: "POST",
      body: formData
    });

    const result = await res.json();
    if (!res.ok) throw new Error(result.error || "Extraction failed.");

    populateAdminFields(tabName, result.data);

    fileList.innerHTML = `
      Uploaded: <strong>${file.name}</strong>
      <button class="delete-btn" onclick="deleteFile('${tabName}')">Delete</button>
    `;
  } catch (err) {
    fileList.innerHTML = `<span style="color:red;">Error: ${err.message}</span>`;
  }
}

function deleteFile(tabName) {
  if (!confirm(`Delete this ${tabName.toUpperCase()} file and wipe its data?`)) return;
  if (!confirm(`Are you sure? All ${tabName.toUpperCase()} fields will be cleared.`)) return;

  document.getElementById(`file-${tabName}`).value = "";
  document.getElementById(`filelist-${tabName}`).innerHTML = "No file uploaded.";

  const panel = document.getElementById(`tab-${tabName}`);
  panel.querySelectorAll("input, select").forEach(el => {
    if (el.type === "file") return;
    if (el.type === "checkbox") el.checked = false;
    else el.value = "";
  });
}