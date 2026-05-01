const els = {
  accuracy: document.querySelector("#accuracy"),
  displayName: document.querySelector("#displayName"),
  latitude: document.querySelector("#latitude"),
  longitude: document.querySelector("#longitude"),
  mapFallback: document.querySelector("#mapFallback"),
  saveName: document.querySelector("#saveName"),
  start: document.querySelector("#startTracking"),
  statusDot: document.querySelector("#statusDot"),
  statusText: document.querySelector("#statusText"),
  stop: document.querySelector("#stopTracking"),
  timestamp: document.querySelector("#timestamp")
};

const userId = getUserId();
let map;
let marker;
let accuracyCircle;
let watchId = null;

window.addEventListener("load", () => {
  initMap();
  initIdentity();
  checkPermissionState();
});

els.start.addEventListener("click", startTracking);
els.stop.addEventListener("click", stopTracking);
els.saveName.addEventListener("click", saveName);

function initMap() {
  if (!window.L) {
    setStatus("Map library could not load. Check your connection.", "error");
    return;
  }

  map = L.map("map", { zoomControl: false }).setView([20.5937, 78.9629], 5);
  L.control.zoom({ position: "bottomright" }).addTo(map);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19
  }).addTo(map);

  els.mapFallback.hidden = true;
}

function initIdentity() {
  els.displayName.value = localStorage.getItem("trackerName") || "";
}

async function checkPermissionState() {
  if (!("geolocation" in navigator)) {
    setStatus("This browser does not support geolocation.", "error");
    els.start.disabled = true;
    return;
  }

  if (!window.isSecureContext) {
    setStatus("Geolocation requires HTTPS, except on localhost.", "error");
    return;
  }

  if (navigator.permissions?.query) {
    try {
      const result = await navigator.permissions.query({ name: "geolocation" });
      if (result.state === "granted") setStatus("Location permission is already allowed.", "ready");
      if (result.state === "denied") setStatus("Location permission is blocked in this browser.", "error");
      result.addEventListener("change", () => checkPermissionState());
    } catch (_error) {
      setStatus("Ready to request location permission.", "ready");
    }
  }
}

function startTracking() {
  if (!("geolocation" in navigator)) {
    setStatus("This browser does not support geolocation.", "error");
    return;
  }

  setStatus("Requesting location permission...", "pending");
  els.start.disabled = true;

  watchId = navigator.geolocation.watchPosition(handlePosition, handleLocationError, {
    enableHighAccuracy: true,
    maximumAge: 2000,
    timeout: 15000
  });

  els.stop.disabled = false;
}

function stopTracking() {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }

  els.start.disabled = false;
  els.stop.disabled = true;
  setStatus("Tracking stopped.", "ready");
}

async function handlePosition(position) {
  const { latitude, longitude, accuracy, speed, heading } = position.coords;
  const payload = {
    userId,
    name: getDisplayName(),
    latitude,
    longitude,
    accuracy,
    speed,
    heading
  };

  renderPosition(payload);
  setStatus("Live tracking active.", "active");

  try {
    await fetch("/api/location", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
  } catch (_error) {
    setStatus("Tracking locally. Backend update failed.", "error");
  }
}

function handleLocationError(error) {
  els.start.disabled = false;
  els.stop.disabled = true;

  const messages = {
    1: "Location permission was denied.",
    2: "Location is currently unavailable.",
    3: "Location request timed out."
  };

  setStatus(messages[error.code] || "Unable to read location.", "error");
}

function renderPosition(location) {
  const latLng = [location.latitude, location.longitude];

  els.latitude.textContent = location.latitude.toFixed(6);
  els.longitude.textContent = location.longitude.toFixed(6);
  els.accuracy.textContent = location.accuracy ? `${Math.round(location.accuracy)} m` : "--";
  els.timestamp.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  if (!map) return;

  if (!marker) {
    marker = L.marker(latLng).addTo(map);
    accuracyCircle = L.circle(latLng, { radius: location.accuracy || 25 }).addTo(map);
    map.setView(latLng, 16);
    return;
  }

  marker.setLatLng(latLng);
  accuracyCircle.setLatLng(latLng);
  accuracyCircle.setRadius(location.accuracy || 25);
  map.panTo(latLng, { animate: true });
}

function saveName() {
  localStorage.setItem("trackerName", els.displayName.value.trim());
  setStatus("Display name saved.", watchId === null ? "ready" : "active");
}

function getDisplayName() {
  return els.displayName.value.trim() || "Mobile user";
}

function getUserId() {
  const existing = localStorage.getItem("trackerUserId");
  if (existing) return existing;

  const generated = crypto.randomUUID ? crypto.randomUUID() : `user-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  localStorage.setItem("trackerUserId", generated);
  return generated;
}

function setStatus(message, state) {
  els.statusText.textContent = message;
  els.statusDot.dataset.state = state;
}
