const $ = selector => document.querySelector(selector);
let currentPath = ".";
let refreshTimer;

async function api(path, options = {}) {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error((await response.json()).error || "Error de conexión");
  return response.json();
}

async function refreshStatus() {
  try {
    const data = await api("/api/status");
    const running = data.running;
    $("#statusBadge").textContent = running ? "Online" : "Offline";
    $("#statusBadge").className = `status ${running ? "online" : "offline"}`;
    $("#statusText").textContent = running ? "Online" : "Offline";
    $("#serverDir").textContent = data.serverDir;
    $("#activity").textContent = data.logs.join("\n") || "Sin actividad registrada";
    $("#consoleLog").textContent = data.logs.join("\n") || "Sin actividad registrada";
  } catch (error) {
    $("#activity").textContent = error.message;
  }
}

async function action(path) {
  try { await api(path, { method: "POST" }); refreshStatus(); }
  catch (error) { alert(error.message); }
}

$("#startBtn").onclick = () => action("/api/start");
$("#stopBtn").onclick = () => action("/api/stop");
$("#restartBtn").onclick = () => action("/api/restart");
$("#refreshLog").onclick = refreshStatus;

$("#commandForm").onsubmit = async event => {
  event.preventDefault();
  const input = $("#commandInput");
  try {
    await api("/api/command", { method:"POST", headers:{ "Content-Type":"application/json" }, body:JSON.stringify({ command: input.value }) });
    input.value = "";
    refreshStatus();
  } catch (error) { alert(error.message); }
};

async function loadFiles() {
  try {
    const data = await api(`/api/files?path=${encodeURIComponent(currentPath)}`);
    const list = $("#fileList");
    list.innerHTML = "";
    for (const entry of data.entries.sort((a,b) => (b.type === "directory") - (a.type === "directory") || a.name.localeCompare(b.name))) {
      const row = document.createElement("div");
      row.className = "file-row";
      row.innerHTML = `<span>${entry.type === "directory" ? "📁" : "📄"} ${entry.name}</span><span>${entry.size == null ? "" : `${entry.size} bytes`}</span>`;
      if (entry.type === "directory") row.onclick = () => { currentPath = currentPath === "." ? entry.name : `${currentPath}/${entry.name}`; loadFiles(); };
      list.appendChild(row);
    }
  } catch (error) { $("#fileList").textContent = error.message; }
}

$("#parentDir").onclick = () => {
  const parts = currentPath.split(/[\\/]/).filter(Boolean);
  parts.pop();
  currentPath = parts.join("/") || ".";
  loadFiles();
};

$("#backupBtn").onclick = async () => {
  try {
    const result = await api("/api/backups", { method:"POST" });
    $("#backupResult").textContent = `Respaldo creado: ${result.name} (${result.bytes} bytes)`;
  } catch (error) { $("#backupResult").textContent = error.message; }
};

async function loadManagement() {
  try {
    const [kits, roles, jobs, audits] = await Promise.all([
      api("/api/kits"),
      api("/api/roles"),
      api("/api/jobs"),
      api("/api/audits")
    ]);
    $("#kitSelect").innerHTML = kits.kits.map(kit => `<option value="${kit}">${kit}</option>`).join("");
    $("#roleSelect").innerHTML = roles.roles.map(role => `<option value="${role}">${role}</option>`).join("");
    $("#jobSelect").innerHTML = jobs.jobs.map(job => `<option value="${job}">${job}</option>`).join("");
    $("#auditList").innerHTML = audits.audits.length
      ? audits.audits.map(row => `<div class="audit-row">${row.at} · ${row.action} · ${row.player}${row.role ? ` · ${row.role}` : ""}${row.job ? ` · ${row.job}` : ""}${row.kit ? ` · ${row.kit}` : ""}</div>`).join("")
      : '<div class="audit-row">Sin acciones registradas</div>';
  } catch (error) {
    $("#managementResult").textContent = error.message;
  }
}

async function managementAction(endpoint, body) {
  try {
    const result = await api(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    $("#managementResult").textContent = result.message;
    await loadManagement();
  } catch (error) {
    $("#managementResult").textContent = error.message;
  }
}

$("#applyRole").onclick = () => managementAction("/api/role", {
  player: $("#rolePlayer").value,
  role: $("#roleSelect").value
});

$("#assignJob").onclick = () => managementAction("/api/job", {
  player: $("#jobPlayer").value,
  job: $("#jobSelect").value,
  action: "assign"
});

$("#removeJob").onclick = () => managementAction("/api/job", {
  player: $("#jobPlayer").value,
  job: $("#jobSelect").value,
  action: "remove"
});

$("#grantKit").onclick = () => managementAction("/api/kit/grant", {
  player: $("#kitPlayer").value,
  kit: $("#kitSelect").value
});

$("#revokeKit").onclick = () => managementAction("/api/kit/revoke", {
  player: $("#kitPlayer").value,
  kit: $("#kitSelect").value
});

document.querySelectorAll(".nav").forEach(button => button.onclick = () => {
  document.querySelectorAll(".nav").forEach(item => item.classList.remove("active"));
  document.querySelectorAll(".view").forEach(view => view.classList.remove("active"));
  button.classList.add("active");
  $(`#${button.dataset.view}`).classList.add("active");
  if (button.dataset.view === "files") loadFiles();
  if (button.dataset.view === "users") loadManagement();
});

refreshStatus();
loadManagement();
refreshTimer = setInterval(refreshStatus, 3000);
