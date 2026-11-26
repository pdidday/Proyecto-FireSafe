// ==================== ESTADO GLOBAL ====================
let map = null;
let currentTileLayer = null;
let userMarker = null;
let userCircle = null;
let userCoords = { lat: -33.4489, lng: -70.6693 }; // Santiago por defecto si GPS falla
let gpsWatchId = null;
let activeFilter = 'ALL';
let soundEnabled = true;
let fireMarkersLayer = null;

// Focos iniciales distribuidos en todo el territorio nacional
let fireIncidents = [
  {
    id: 'FS-101',
    title: 'Reserva Nacional Lago Peñuelas',
    region: 'Valparaíso',
    lat: -33.175,
    lng: -71.532,
    severity: 'CRÍTICO',
    temp: '485°C',
    hectares: 142,
    wind: '38 km/h SO',
    time: 'Hace 4 min'
  },
  {
    id: 'FS-102',
    title: 'Cerro San Cristóbal - Ladera Norte',
    region: 'Metropolitana',
    lat: -33.418,
    lng: -70.633,
    severity: 'ALTO',
    temp: '320°C',
    hectares: 18,
    wind: '22 km/h O',
    time: 'Hace 11 min'
  },
  {
    id: 'FS-103',
    title: 'Sector Santa Juana - Ruta de la Madera',
    region: 'Biobío',
    lat: -37.175,
    lng: -72.938,
    severity: 'CRÍTICO',
    temp: '510°C',
    hectares: 310,
    wind: '44 km/h S',
    time: 'Hace 19 min'
  },
  {
    id: 'FS-104',
    title: 'Parque Nacional Conguillío - Acceso Sur',
    region: 'La Araucanía',
    lat: -38.685,
    lng: -71.642,
    severity: 'MODERADO',
    temp: '215°C',
    hectares: 9,
    wind: '15 km/h SE',
    time: 'Hace 27 min'
  },
  {
    id: 'FS-105',
    title: 'Quebrada de Macul - Precordillera',
    region: 'Metropolitana',
    lat: -33.485,
    lng: -70.512,
    severity: 'ALTO',
    temp: '295°C',
    hectares: 24,
    wind: '19 km/h O',
    time: 'Hace 33 min'
  },
  {
    id: 'FS-106',
    title: 'Bosque Nativo Cauquenes Costa',
    region: 'Maule',
    lat: -35.967,
    lng: -72.316,
    severity: 'MODERADO',
    temp: '198°C',
    hectares: 12,
    wind: '25 km/h SO',
    time: 'Hace 42 min'
  }
];

// ==================== INICIALIZACIÓN ====================
document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();
  checkSession();
  setInterval(updateClock, 1000);
});

function updateClock() {
  const clockEl = document.getElementById('last-update-clock');
  if (clockEl) {
    clockEl.textContent = new Date().toLocaleTimeString('es-CL');
  }
}

// ==================== AUTENTICACIÓN (LOGIN / REGISTER) ====================
function switchAuthTab(tab) {
  const loginForm = document.getElementById('form-login');
  const regForm = document.getElementById('form-register');
  const tabLogin = document.getElementById('tab-login');
  const tabReg = document.getElementById('tab-register');
  hideAuthMessage();

  if (tab === 'login') {
    loginForm.classList.remove('hidden');
    regForm.classList.add('hidden');
    tabLogin.classList.add('active');
    tabReg.classList.remove('active');
  } else {
    loginForm.classList.add('hidden');
    regForm.classList.remove('hidden');
    tabLogin.classList.remove('active');
    tabReg.classList.add('active');
  }
}

function showAuthMessage(msg, type = 'error') {
  const box = document.getElementById('auth-message');
  box.textContent = msg;
  box.className = `auth-message ${type}`;
}

function hideAuthMessage() {
  document.getElementById('auth-message').className = 'auth-message hidden';
}

function handleRegister(e) {
  e.preventDefault();
  const name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim().toLowerCase();
  const region = document.getElementById('reg-region').value;
  const role = document.getElementById('reg-role').value;
  const password = document.getElementById('reg-password').value;

  const users = JSON.parse(localStorage.getItem('firesafe_users') || '[]');
  if (users.some(u => u.email === email)) {
    showAuthMessage('Este correo ya se encuentra registrado en el sistema.', 'error');
    return;
  }

  const newUser = { name, email, region, role, password };
  users.push(newUser);
  localStorage.setItem('firesafe_users', JSON.stringify(users));
  localStorage.setItem('firesafe_session', JSON.stringify(newUser));

  enterDashboard(newUser);
}

function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim().toLowerCase();
  const password = document.getElementById('login-password').value;

  const users = JSON.parse(localStorage.getItem('firesafe_users') || '[]');
  const found = users.find(u => u.email === email && u.password === password);

  if (!found) {
    showAuthMessage('Credenciales incorrectas. Verifica tu correo o usa el acceso demo.', 'error');
    return;
  }

  localStorage.setItem('firesafe_session', JSON.stringify(found));
  enterDashboard(found);
}

function loginDemo() {
  const demoUser = {
    name: 'Comandante Demo',
    email: 'demo@firesafe.cl',
    region: 'Metropolitana',
    role: 'Central Nacional CONAF/SENAPRED'
  };
  localStorage.setItem('firesafe_session', JSON.stringify(demoUser));
  enterDashboard(demoUser);
}

function checkSession() {
  const session = JSON.parse(localStorage.getItem('firesafe_session') || 'null');
  if (session) {
    enterDashboard(session);
  }
}

function handleLogout() {
  localStorage.removeItem('firesafe_session');
  if (gpsWatchId !== null) {
    navigator.geolocation.clearWatch(gpsWatchId);
  }
  document.getElementById('dashboard-view').classList.add('hidden');
  document.getElementById('auth-view').classList.remove('hidden');
}

function enterDashboard(user) {
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('dashboard-view').classList.remove('hidden');

  document.getElementById('display-user-name').textContent = user.name;
  document.getElementById('display-user-role').textContent = `${user.role} • ${user.region || 'Chile'}`;

  lucide.createIcons();
  initMap();
  startRealtimeGPS();
  renderFireList();
  updateKPIs();
}

// ==================== MAPA INTERACTIVO (LEAFLET) ====================
const tileLayers = {
  dark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  satellite: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  topo: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png'
};

function initMap() {
  if (map) {
    map.invalidateSize();
    return;
  }

  map = L.map('map', {
    center: [-35.6751, -71.5430], // Vista nacional de Chile
    zoom: 5,
    zoomControl: true
  });

  currentTileLayer = L.tileLayer(tileLayers.dark, {
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 18
  }).addTo(map);

  fireMarkersLayer = L.layerGroup().addTo(map);

  // Clic en el mapa para reportar incendio en cualquier punto del país
  map.on('click', (e) => {
    openReportModal(e.latlng.lat, e.latlng.lng);
  });

  renderFireMarkers();
}

function switchMapLayer(type, btn) {
  document.querySelectorAll('.layer-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');

  if (currentTileLayer) {
    map.removeLayer(currentTileLayer);
  }
  currentTileLayer = L.tileLayer(tileLayers[type], { maxZoom: 18 }).addTo(map);
}

function renderFireMarkers() {
  if (!fireMarkersLayer) return;
  fireMarkersLayer.clearLayers();

  fireIncidents.forEach((fire) => {
    const color = fire.severity === 'CRÍTICO' ? '#ef4444' :
                  fire.severity === 'ALTO' ? '#ff5722' : '#f59e0b';

    const customIcon = L.divIcon({
      className: '',
      html: `<div class="fire-marker-pin" style="background:${color};"></div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11]
    });

    const dist = calculateDistanceKm(userCoords.lat, userCoords.lng, fire.lat, fire.lng);

    const marker = L.marker([fire.lat, fire.lng], { icon: customIcon })
      .bindPopup(`
        <div style="color:#111; font-family:Inter,sans-serif; min-width:190px;">
          <strong style="color:${color}; font-size:13px;">[${fire.severity}] ${fire.title}</strong><br/>
          <small>Región: ${fire.region}</small><hr style="margin:6px 0; border:0; border-top:1px solid #ddd;"/>
          <div style="font-size:12px;">
            <b>Superficie:</b> ${fire.hectares} ha<br/>
            <b>Temp. Térmica:</b> ${fire.temp}<br/>
            <b>Viento:</b> ${fire.wind}<br/>
            <b>Distancia a ti:</b> ${dist.toFixed(1)} km
          </div>
        </div>
      `);

    fireMarkersLayer.addLayer(marker);
  });
}

// ==================== UBICACIÓN GPS EN TIEMPO REAL ====================
function startRealtimeGPS() {
  const gpsText = document.getElementById('gps-coords-text');

  if (!('geolocation' in navigator)) {
    gpsText.textContent = 'GPS: No soportado';
    updateUserLocationOnMap(userCoords.lat, userCoords.lng, false);
    return;
  }

  gpsWatchId = navigator.geolocation.watchPosition(
    (pos) => {
      userCoords = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude
      };
      gpsText.textContent = `GPS: ${userCoords.lat.toFixed(4)}, ${userCoords.lng.toFixed(4)}`;
      updateUserLocationOnMap(userCoords.lat, userCoords.lng, false);
      renderFireList();
      updateKPIs();
    },
    () => {
      gpsText.textContent = `GPS Simulado: ${userCoords.lat.toFixed(4)}, ${userCoords.lng.toFixed(4)}`;
      updateUserLocationOnMap(userCoords.lat, userCoords.lng, false);
      renderFireList();
      updateKPIs();
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
  );
}

function locateUser(flyTo = true) {
  if ('geolocation' in navigator) {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        userCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        updateUserLocationOnMap(userCoords.lat, userCoords.lng, flyTo);
        renderFireList();
        updateKPIs();
      },
      () => {
        updateUserLocationOnMap(userCoords.lat, userCoords.lng, flyTo);
      }
    );
  }
}

function updateUserLocationOnMap(lat, lng, flyTo) {
  if (!map) return;

  const userIcon = L.divIcon({
    className: '',
    html: `<div class="user-gps-pin"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  });

  if (userMarker) {
    userMarker.setLatLng([lat, lng]);
    userCircle.setLatLng([lat, lng]);
  } else {
    userMarker = L.marker([lat, lng], { icon: userIcon })
      .addTo(map)
      .bindPopup('<b>Tu Ubicación en Tiempo Real</b><br/>Radio de vigilancia: 15 km');

    userCircle = L.circle([lat, lng], {
      radius: 15000,
      color: '#06b6d4',
      fillColor: '#06b6d4',
      fillOpacity: 0.08,
      weight: 1
    }).addTo(map);
  }

  if (flyTo) {
    map.flyTo([lat, lng], 11, { duration: 1.4 });
  }
}

// ==================== CÁLCULOS, LISTADO Y ALERTAS ====================
function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function setSeverityFilter(filter, btn) {
  activeFilter = filter;
  document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  renderFireList();
}

function renderFireList() {
  const listEl = document.getElementById('fire-list');
  const query = document.getElementById('search-region').value.toLowerCase();

  const sorted = fireIncidents
    .map(f => ({
      ...f,
      distance: calculateDistanceKm(userCoords.lat, userCoords.lng, f.lat, f.lng)
    }))
    .filter(f => {
      const matchesFilter = activeFilter === 'ALL' || f.severity === activeFilter;
      const matchesQuery = f.title.toLowerCase().includes(query) || f.region.toLowerCase().includes(query);
      return matchesFilter && matchesQuery;
    })
    .sort((a, b) => a.distance - b.distance);

  listEl.innerHTML = sorted.map(fire => {
    const sevClass = fire.severity === 'CRÍTICO' ? 'critical' :
                     fire.severity === 'ALTO' ? 'high' : 'moderate';
    const badgeClass = `badge-${sevClass}`;

    return `
      <div class="fire-card ${sevClass}" onclick="focusFire(${fire.lat}, ${fire.lng})">
        <div class="fire-card-top">
          <span class="fire-title">${fire.title}</span>
          <span class="severity-badge ${badgeClass}">${fire.severity}</span>
        </div>
        <div style="font-size:0.78rem; color:#8b949e;">Región de ${fire.region} • ${fire.time}</div>
        <div class="fire-meta">
          <span>📍 ${fire.distance.toFixed(1)} km</span>
          <span>🔥 ${fire.hectares} ha</span>
          <span>🌡️ ${fire.temp}</span>
        </div>
      </div>
    `;
  }).join('');
}

function updateKPIs() {
  document.getElementById('kpi-total').textContent = fireIncidents.length;
  const criticalCount = fireIncidents.filter(f => f.severity === 'CRÍTICO').length;
  document.getElementById('kpi-critical').textContent = criticalCount;

  if (fireIncidents.length > 0) {
    const distances = fireIncidents.map(f => ({
      fire: f,
      dist: calculateDistanceKm(userCoords.lat, userCoords.lng, f.lat, f.lng)
    }));
    distances.sort((a, b) => a.dist - b.dist);
    const nearest = distances[0];

    document.getElementById('kpi-nearest').textContent = `${nearest.dist.toFixed(1)} km`;

    // Activar banner si hay incendio a menos de 25 km
    const banner = document.getElementById('proximity-banner');
    if (nearest.dist <= 25) {
      banner.classList.remove('hidden');
      document.getElementById('proximity-text').textContent =
        `ALERTA DE PROXIMIDAD: "${nearest.fire.title}" está a solo ${nearest.dist.toFixed(1)} km de tu ubicación.`;
    } else {
      banner.classList.add('hidden');
    }
  }
}

function focusFire(lat, lng) {
  if (map) {
    map.flyTo([lat, lng], 12, { duration: 1.2 });
  }
}

function focusNearestFire() {
  if (fireIncidents.length === 0) return;
  const sorted = [...fireIncidents].sort((a, b) =>
    calculateDistanceKm(userCoords.lat, userCoords.lng, a.lat, a.lng) -
    calculateDistanceKm(userCoords.lat, userCoords.lng, b.lat, b.lng)
  );
  focusFire(sorted[0].lat, sorted[0].lng);
}

// ==================== REPORTE / SIMULACIÓN DE NUEVOS INCENDIOS ====================
function openReportModal(lat = null, lng = null) {
  document.getElementById('report-modal').classList.remove('hidden');
  document.getElementById('rep-lat').value = (lat !== null ? lat : userCoords.lat).toFixed(5);
  document.getElementById('rep-lng').value = (lng !== null ? lng : userCoords.lng).toFixed(5);
}

function closeReportModal() {
  document.getElementById('report-modal').classList.add('hidden');
}

function fillModalWithUserGPS() {
  document.getElementById('rep-lat').value = userCoords.lat.toFixed(5);
  document.getElementById('rep-lng').value = userCoords.lng.toFixed(5);
}

function submitFireReport(e) {
  e.preventDefault();
  const title = document.getElementById('rep-title').value.trim();
  const lat = parseFloat(document.getElementById('rep-lat').value);
  const lng = parseFloat(document.getElementById('rep-lng').value);
  const severity = document.getElementById('rep-severity').value;
  const hectares = parseInt(document.getElementById('rep-hectares').value, 10);

  const newFire = {
    id: `FS-${Math.floor(200 + Math.random() * 800)}`,
    title,
    region: 'Reporte en Tiempo Real',
    lat,
    lng,
    severity,
    temp: severity === 'CRÍTICO' ? '470°C' : severity === 'ALTO' ? '310°C' : '210°C',
    hectares,
    wind: '26 km/h SO',
    time: 'Ahora mismo'
  };

  fireIncidents.unshift(newFire);
  renderFireMarkers();
  renderFireList();
  updateKPIs();
  closeReportModal();
  focusFire(lat, lng);
  playAlertBeep();
  document.getElementById('rep-title').value = '';
}

// ==================== ALARMA SONORA (WEB AUDIO API) ====================
function toggleAlarmSound() {
  soundEnabled = !soundEnabled;
  const icon = document.getElementById('sound-icon');
  icon.setAttribute('data-lucide', soundEnabled ? 'volume-2' : 'volume-x');
  lucide.createIcons();
}

function playAlertBeep() {
  if (!soundEnabled) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch (err) {
    console.warn('Audio bloqueado por el navegador hasta interacción del usuario.');
  }
}