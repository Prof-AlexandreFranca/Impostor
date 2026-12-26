import { uid } from './game.js';

const KEY = 'infiltrado.locations.v1';

export function loadLocations() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

export function saveLocations(locations) {
  localStorage.setItem(KEY, JSON.stringify(locations));
  if (window.isFirebaseConfigured?.() && window.firebase?.database) {
    const byId = Object.fromEntries(locations.map((location) => [location.id, location]));
    window.firebase.database().ref('locations').set(byId).catch((error) => console.warn('Não foi possível sincronizar os locais.', error));
  }
  window.dispatchEvent(new CustomEvent('locations:changed', { detail: locations }));
}

export function initLocationSync() {
  if (!window.isFirebaseConfigured?.() || !window.firebase?.database) return false;
  try {
    if (!window.firebase.apps.length) window.firebase.initializeApp(window.INFILTRADO_FIREBASE_CONFIG);
    window.firebase.database().ref('locations').on('value', (snapshot) => {
      const value = snapshot.val();
      if (!value) return;
      const locations = Object.values(value).sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      localStorage.setItem(KEY, JSON.stringify(locations));
      window.dispatchEvent(new CustomEvent('locations:changed', { detail: locations }));
    });
    return true;
  } catch (error) {
    console.warn('Cadastro de locais seguirá localmente.', error);
    return false;
  }
}

export function createLocation(name) {
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Informe o nome do local.');
  const location = {
    id: uid('loc'),
    name: cleanName.toUpperCase(),
    qrToken: `infiltrado:local:${uid('qr')}`,
    active: true,
    createdAt: Date.now()
  };
  const locations = loadLocations();
  locations.unshift(location);
  saveLocations(locations);
  return location;
}

export function updateLocation(id, name) {
  const locations = loadLocations();
  const location = locations.find((item) => item.id === id);
  if (!location) throw new Error('Local não encontrado.');
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Informe o nome do local.');
  location.name = cleanName.toUpperCase();
  saveLocations(locations);
  return location;
}

export function setLocationActive(id, active) {
  const locations = loadLocations();
  const location = locations.find((item) => item.id === id);
  if (!location) throw new Error('Local não encontrado.');
  location.active = Boolean(active);
  saveLocations(locations);
  return location;
}

export function activeLocations() {
  return loadLocations().filter((location) => location.active);
}

export function findLocation(id) {
  return loadLocations().find((location) => location.id === id) || null;
}

export function ensureStarterLocations() {
  const locations = loadLocations();
  if (locations.length) return locations;
  const starterNames = ['COZINHA', 'SALA', 'VARANDA', 'GARAGEM', 'JARDIM', 'PISCINA'];
  const seeded = starterNames.map((name) => ({
    id: uid('loc'),
    name,
    qrToken: `infiltrado:local:${uid('qr')}`,
    active: true,
    createdAt: Date.now()
  }));
  saveLocations(seeded);
  return seeded;
}

export function renderQrCode(container, token, size = 156) {
  container.innerHTML = '';
  if (window.QRCode) {
    // qrcodejs é propositalmente carregado de forma leve no index.html.
    new window.QRCode(container, { text: token, width: size, height: size, colorDark: '#0a1118', colorLight: '#ffffff' });
    return true;
  }
  const fallback = document.createElement('div');
  fallback.className = 'qr-fallback';
  fallback.textContent = token;
  container.appendChild(fallback);
  return false;
}
