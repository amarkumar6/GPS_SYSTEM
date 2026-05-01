const state = {
  map: null,
  bounds: null,
  markers: new Map(),
  locations: new Map()
};

const els = {
  fallback: document.querySelector("#adminFallback"),
  logout: document.querySelector("#logoutButton"),
  userCount: document.querySelector("#userCount"),
  userList: document.querySelector("#userList")
};

window.addEventListener("load", () => {
  initAdminMap();
  loadSnapshot();
  connectStream();
});

els.logout.addEventListener("click", async () => {
  await fetch("/api/evaluator/logout", { method: "POST" });
  window.location.assign("/login?next=/evaluator");
});

function initAdminMap() {
  if (!window.L) return;

  state.map = L.map("adminMap", { zoomControl: false }).setView([20.5937, 78.9629], 5);
  L.control.zoom({ position: "bottomright" }).addTo(state.map);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19
  }).addTo(state.map);
}

async function loadSnapshot() {
  try {
    const response = await fetch("/api/locations");
    if (response.status === 401) {
      redirectToLogin();
      return;
    }
    const data = await response.json();
    applyLocations(data.locations || []);
  } catch (_error) {
    renderList();
  }
}

function connectStream() {
  const source = new EventSource("/api/locations/stream");

  source.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.locations) applyLocations(message.locations);
    if (message.location) applyLocations([message.location]);
  };

  source.onerror = () => {
    if (state.locations.size === 0) redirectToLogin();
  };
}

function applyLocations(locations) {
  for (const location of locations) {
    state.locations.set(location.userId, location);
    upsertMarker(location);
  }

  renderList();
  fitMap();
}

function upsertMarker(location) {
  if (!state.map) return;

  const latLng = [location.latitude, location.longitude];
  const label = `${escapeText(location.name)}<br>${formatTime(location.timestamp)}`;
  const marker = state.markers.get(location.userId);

  if (marker) {
    marker.setLatLng(latLng).setPopupContent(label);
    return;
  }

  state.markers.set(location.userId, L.marker(latLng).addTo(state.map).bindPopup(label));
}

function fitMap() {
  if (!state.map || state.locations.size === 0) return;

  els.fallback.hidden = true;
  const points = [...state.locations.values()].map((location) => [location.latitude, location.longitude]);
  const bounds = L.latLngBounds(points);
  state.map.fitBounds(bounds, { animate: true, maxZoom: 16, padding: [32, 32] });
}

function renderList() {
  const locations = [...state.locations.values()].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  els.userCount.textContent = `${locations.length} ${locations.length === 1 ? "user" : "users"}`;

  if (locations.length === 0) {
    els.userList.innerHTML = '<p class="empty-state">No live locations yet.</p>';
    return;
  }

  els.userList.innerHTML = locations.map((location) => `
    <button class="user-row" type="button" data-user-id="${escapeText(location.userId)}">
      <span>
        <strong>${escapeText(location.name)}</strong>
        <small>${formatTime(location.timestamp)}</small>
      </span>
      <span class="coords">${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}</span>
    </button>
  `).join("");

  for (const row of els.userList.querySelectorAll(".user-row")) {
    row.addEventListener("click", () => focusUser(row.dataset.userId));
  }
}

function focusUser(userId) {
  const location = state.locations.get(userId);
  const marker = state.markers.get(userId);
  if (!location || !state.map) return;

  state.map.setView([location.latitude, location.longitude], 17, { animate: true });
  marker?.openPopup();
}

function formatTime(value) {
  return new Date(value).toLocaleString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    month: "short",
    day: "numeric"
  });
}

function escapeText(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));
}

function redirectToLogin() {
  window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
}
