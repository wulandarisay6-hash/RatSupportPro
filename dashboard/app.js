let authToken = sessionStorage.getItem("adminToken");
let socket = null;

const $ = id => document.getElementById(id);

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + authToken,
      ...(options.headers || {})
    }
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Request failed");
  }

  return data;
}

function showDashboard() {
  $("login").classList.add("hidden");
  $("dashboard").classList.remove("hidden");
  connectSocket();
  refresh();
  loadLicenses();
}

async function login() {
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: $("username").value,
        password: $("password").value
      })
    });

    const data = await response.json();

    if (!response.ok) throw new Error(data.error);

    authToken = data.token;
    sessionStorage.setItem("adminToken", authToken);
    showDashboard();
  } catch (error) {
    $("loginError").textContent = error.message;
  }
}

function connectSocket() {
  if (socket) socket.disconnect();

  socket = io({
    auth: { token: authToken }
  });

  socket.on("connect", () => {
    $("connection").textContent = "Connected";
  });

  socket.on("connect_error", () => {
    $("connection").textContent = "Disconnected";
  });

  socket.on("device:update", refresh);
  socket.on("device:removed", refresh);
  socket.on("devices:refresh", refresh);
}

async function refresh() {
  try {
    const devices = await api("/api/devices");

    $("total").textContent = devices.length;
    $("online").textContent =
      devices.filter(d => d.status === "online").length;
    $("offline").textContent =
      devices.filter(d => d.status === "offline").length;

    const rows = $("deviceRows");
    rows.replaceChildren();

    devices.forEach(d => {
      const tr = document.createElement("tr");

      const values = [
        d.name,
        d.model,
        d.status,
        d.status === "online" && d.health?.battery !== null
          ? (d.health?.battery ?? "—") + "%"
          : "—",
        d.lastSeen ? new Date(d.lastSeen).toLocaleString() : "—"
      ];

      values.forEach(value => {
        const td = document.createElement("td");
        td.textContent = value;
        tr.appendChild(td);
      });

      const action = document.createElement("td");
      const button = document.createElement("button");
      button.textContent = "Revoke";
      button.onclick = () => removeDevice(d.id);
      action.appendChild(button);
      tr.appendChild(action);
      rows.appendChild(tr);
    });
  } catch (error) {
    if (error.message.includes("Authentication")) logout();
  }
}

async function removeDevice(id) {
  if (!confirm("Revoke this device's access?")) return;

  try {
    await api("/api/devices/" + encodeURIComponent(id), {
      method: "DELETE"
    });
    refresh();
  } catch (error) {
    alert(error.message);
  }
}

async function pairing() {
  try {
    const data = await api("/api/pairing", {
      method: "POST",
      body: JSON.stringify({})
    });

    $("pairCode").textContent = data.code;
  } catch (error) {
    alert(error.message);
  }
}

async function createLicense() {
  try {
    const data = await api("/api/licenses", {
      method: "POST",
      body: JSON.stringify({
        type: $("licenseType").value,
        customer: $("customer").value
      })
    });

    $("licenseResult").textContent =
      "New license: " + data.key +
      "\nType: " + data.type +
      "\nExpires: " + (data.expiresAt || "Never");

    loadLicenses();
  } catch (error) {
    alert(error.message);
  }
}

async function loadLicenses() {
  try {
    const licenses = await api("/api/licenses");
    const container = $("licenseRows");
    container.replaceChildren();

    licenses.forEach(item => {
      const p = document.createElement("p");
      p.textContent =
        item.customer + " — " + item.type +
        " — " + (item.expiresAt || "Lifetime");
      container.appendChild(p);
    });
  } catch {}
}

function logout() {
  sessionStorage.removeItem("adminToken");
  authToken = null;
  if (socket) socket.disconnect();
  $("dashboard").classList.add("hidden");
  $("login").classList.remove("hidden");
}

$("loginBtn").onclick = login;
$("pairBtn").onclick = pairing;
$("refreshBtn").onclick = refresh;
$("licenseBtn").onclick = createLicense;
$("logout").onclick = logout;

if (authToken) showDashboard();
