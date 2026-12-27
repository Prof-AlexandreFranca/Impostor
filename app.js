import {
  addEvent,
  applyArrest,
  applyMurder,
  closeMeeting,
  createRoomState,
  eligibleArrestTargets,
  eligibleMurderTargets,
  eligibleVoters,
  evaluateVictory,
  finishIfNeeded,
  roleLabel,
  reportBody,
  startRoom,
  submitVote,
  tickRoom,
  validateConfig
} from './game.js';
import { activeLocations, createLocation, ensureStarterLocations, findLocation, initLocationSync, loadLocations, renderQrCode, saveLocations, setLocationActive, updateLocation } from './locations.js';
import { missionLocationName, missionProgress, verifyMissionScan } from './missions.js';
import { advanceMeeting, canPlayerVote, meetingPhaseLabel, meetingSecondsLeft } from './meetings.js';
import { printLocationsPdf } from './pdf-generator.js';
import { startQrReader, stopQrReader } from './qr-reader.js';

const ROOM_KEY = 'infiltrado.room.v1';
const PLAYER_KEY = 'infiltrado.player.v1';
const SETUP_KEY = 'infiltrado.setup.v1';
const DEFAULT_CONFIG = {
  participants: 6,
  killers: 1,
  police: 1,
  missionsPerPlayer: 3,
  minMissionsForVote: 1,
  durationMinutes: 30,
  discussionSeconds: 120,
  votingSeconds: 60,
  collectiveGoal: 9,
  arrestsPerPolice: 1
};

let room = readJson(ROOM_KEY, null);
let currentPlayerId = localStorage.getItem(PLAYER_KEY) || null;
let setup = { ...DEFAULT_CONFIG, ...readJson(SETUP_KEY, {}) };
let screen = routeToScreen(window.location.pathname);
let roleRevealed = false;
let qrScanner = null;
let meetingChoice = null;
let selectedPrintIds = new Set();
let sync = { firebase: false, ref: null, listening: false, roomId: null };
let alertedMeetingKey = null;

const app = document.querySelector('#app');

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
}
function writeJson(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
function formatTime(ms) {
  const totalSeconds = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const seconds = (totalSeconds % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}
function formatDate(timestamp) { return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(timestamp); }
function toast(message, tone = '') {
  const node = document.createElement('div');
  node.className = `toast ${tone}`;
  node.textContent = message;
  document.querySelector('#toast-region').appendChild(node);
  setTimeout(() => node.remove(), 4200);
}
function prepareMeetingAlerts() { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); }
function playMeetingAlarm() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const context = new AudioContextClass();
    const start = context.currentTime;
    [0, 0.28, 0.56].forEach((offset) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(720, start + offset);
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.16, start + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.2);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start + offset);
      oscillator.stop(start + offset + 0.22);
    });
    setTimeout(() => context.close().catch(() => {}), 1200);
  } catch { /* áudio pode ser bloqueado pelo navegador */ }
}
function dismissMeetingAlert() { document.querySelector('#meeting-alert')?.remove(); }
function showMeetingAlert() {
  if (document.querySelector('#meeting-alert')) return;
  const alert = document.createElement('section');
  alert.id = 'meeting-alert';
  alert.className = 'meeting-alert-backdrop';
  alert.setAttribute('role', 'alertdialog');
  alert.setAttribute('aria-modal', 'true');
  alert.innerHTML = `<div class="meeting-alert-card"><div class="alert-signal">!</div><div class="eyebrow">ALERTA DA OPERAÇÃO</div><h2>REUNIÃO IMEDIATA</h2><p>Todos devem se reunir agora. A operação está pausada e a discussão já começou.</p><button class="btn-primary btn-block" data-dismiss-meeting-alert>ENTENDI · IR PARA A REUNIÃO</button></div>`;
  document.body.appendChild(alert);
  alert.querySelector('[data-dismiss-meeting-alert]')?.addEventListener('click', () => { dismissMeetingAlert(); if (room && currentPlayerId && screen !== 'player') navigate(`/jogador/${currentPlayerId}`); else render(); });
}
function triggerMeetingAlert() {
  if (!room?.meeting || room.meeting.phase !== 'discussion') return;
  const key = `${room.id}:${room.meeting.id}`;
  if (alertedMeetingKey === key) return;
  alertedMeetingKey = key;
  showMeetingAlert();
  playMeetingAlarm();
  if (navigator.vibrate) navigator.vibrate([350, 150, 350, 150, 700]);
  if ('Notification' in window && Notification.permission === 'granted') new Notification('OPERAÇÃO: INFILTRADO', { body: 'Reunião imediata. Todos devem se reunir agora.', tag: `meeting-${room.meeting.id}`, renotify: true });
  toast('REUNIÃO IMEDIATA: todos devem se reunir agora.', 'error');
}
function routeToScreen(path) {
  if (path.startsWith('/locais')) return 'locations';
  if (path.startsWith('/partida')) return 'setup';
  if (path.startsWith('/sala')) return 'lobby';
  if (path.startsWith('/jogador')) return 'player';
  return 'home';
}
function routePath(path) { const base = siteBasePath(); return base !== '/' && path.startsWith(base) ? `/${path.slice(base.length)}` : path; }
function navigate(path, { replace = false } = {}) {
  const base = siteBasePath();
  const target = path.startsWith(base) ? path : `${base}${path.replace(/^\/+/, '')}`;
  if (replace) history.replaceState({}, '', target); else history.pushState({}, '', target);
  screen = routeToScreen(routePath(target));
  render();
}
function saveRoom() {
  if (!room) return;
  writeJson(ROOM_KEY, room);
  syncToFirebase();
}
function currentPlayer() { return room?.participants?.[currentPlayerId] || null; }
function activeRoomLocations() { return (room?.locationIds || []).map(findLocation).filter(Boolean); }
function isDemo() { return !window.isFirebaseConfigured?.(); }
function urlRoomId() { const pathMatch = window.location.pathname.match(/\/sala\/([^/]+)/); return pathMatch?.[1] || new URLSearchParams(window.location.search).get('sala'); }
function siteBasePath() { const currentPath = window.location.pathname; const routeMarkers = ['/partida', '/locais', '/sala/', '/jogador/']; const markerIndex = routeMarkers.map((marker) => currentPath.indexOf(marker)).filter((index) => index >= 0).sort((a, b) => a - b)[0]; if (markerIndex !== undefined) return `${currentPath.slice(0, markerIndex).replace(/\/+$/, '')}/`; return currentPath.endsWith('/') ? currentPath : `${currentPath}/`; }
function inviteUrl() { const basePath = siteBasePath(); return `${window.location.origin}${basePath}?sala=${encodeURIComponent(sync.roomId || room?.id || '')}`; }
function syncLabel() {
  return isDemo() ? '<span><span class="status-dot demo"></span>Modo demonstração local</span><span class="mono">FIREBASE PENDENTE</span>' : '<span><span class="status-dot"></span>Sincronização Firebase ativa</span><span class="mono">TEMPO REAL</span>';
}

function initFirebase() {
  if (!window.isFirebaseConfigured?.() || !window.firebase?.database) return;
  try {
    if (!window.firebase.apps.length) window.firebase.initializeApp(window.INFILTRADO_FIREBASE_CONFIG);
    sync.firebase = true;
    const requestedRoomId = urlRoomId();
    if (requestedRoomId) subscribeFirebase(requestedRoomId);
    else if (room) subscribeFirebase(room.id);
  } catch (error) {
    console.warn('Firebase indisponível, seguindo em modo local.', error);
  }
}
function subscribeFirebase(roomId) {
  if (!sync.firebase) return;
  if (sync.listening && sync.roomId === roomId) return;
  if (sync.listening && sync.ref) sync.ref.off();
  sync.listening = false;
  sync.ref = null;
  sync.roomId = roomId;
  if (room?.id !== roomId) room = null;
  sync.ref = window.firebase.database().ref(`rooms/${roomId}`);
  sync.ref.on('value', (snapshot) => {
    const value = snapshot.val();
    if (value) {
      room = value;
      writeJson(ROOM_KEY, room);
      if (room.status === 'running' && currentPlayerId && screen === 'lobby') {
        screen = 'player';
        history.replaceState({}, '', `/jogador/${currentPlayerId}`);
      }
      render();
    }
  });
  sync.listening = true;
}
function syncToFirebase() {
  if (!sync.firebase || !room) return;
  const roomId = sync.roomId || room.id;
  if (!sync.ref) sync.ref = window.firebase.database().ref(`rooms/${roomId}`);
  sync.ref.set(room).catch((error) => console.warn('Não foi possível sincronizar a sala.', error));
}
function seedIfNeeded() {
  ensureStarterLocations();
  initFirebase();
  initLocationSync();
}

function baseShell(content, { back = null, secondary = null } = {}) {
  return `<header class="shell-header">
    <button class="brand-lockup" data-action="home" aria-label="Ir para o início"><span class="brand-mark" aria-hidden="true"></span><span class="brand-word">OPERAÇÃO<span>:</span><br>INFILTRADO</span></button>
    <div>${back ? `<button class="back-link" data-action="${back.action}">← ${back.label}</button>` : ''}${secondary || ''}</div>
  </header>${content}`;
}

function render() {
  if (screen === 'home') app.innerHTML = renderHome();
  if (screen === 'locations') app.innerHTML = renderLocations();
  if (screen === 'setup') app.innerHTML = renderSetup();
  if (screen === 'lobby') app.innerHTML = renderLobby();
  if (screen === 'player') app.innerHTML = renderPlayer();
  bindActions();
  if (room?.meeting?.phase === 'discussion') triggerMeetingAlert();
  if (screen === 'locations') hydrateLocationQrs();
  if (screen === 'player' && room?.meeting?.phase === 'result') hydrateMeetingResult();
}

function renderHome() {
  const locations = loadLocations();
  const active = locations.filter((location) => location.active).length;
  return baseShell(`<section class="hero">
    <div class="eyebrow">PROTOCOLO DE JOGO PRESENCIAL · 01</div>
    <h1>A casa virou uma cena.<br><span>Você está dentro.</span></h1>
    <p>Dedução social coordenada pelo próprio celular. Missões por QR Code, alianças instáveis e decisões que mudam a operação em tempo real.</p>
    <div class="hero-actions"><button class="btn-primary" data-action="start-game">INICIAR JOGO <span aria-hidden="true">↗</span></button><button class="btn-secondary" data-action="join-room">ENTRAR EM UMA SALA</button></div>
  </section>
  <section class="home-grid">
    <article class="hero-card"><div><div class="card-kicker">CENTRAL DE PREPARAÇÃO</div><h2>Configure uma operação sem precisar de um mestre de jogo.</h2><p>Cadastre os locais uma vez, imprima os QR Codes e reutilize os mesmos códigos em todas as partidas.</p></div><button class="btn-ghost btn-block" data-action="locations">MEUS LOCAIS E QR CODES →</button></article>
    <article class="panel"><div class="card-kicker">LEITURA DO SISTEMA</div><div class="stats-grid"><div class="stat-card"><div class="stat-value">${active}</div><div class="stat-label">locais ativos</div></div><div class="stat-card"><div class="stat-value">QR</div><div class="stat-label">missões físicas</div></div><div class="stat-card"><div class="stat-value">0</div><div class="stat-label">apps para instalar</div></div></div><div class="sync-strip">${syncLabel()}</div></article>
  </section>
  <section class="panel" style="margin-top:16px"><div class="section-title"><div><div class="card-kicker">COMO FUNCIONA</div><h2>Três movimentos. Uma operação.</h2></div></div><div class="stats-grid"><div class="stat-card"><div class="card-kicker">01</div><div class="stat-label" style="margin-top:10px">Escolha os locais e distribua as missões.</div></div><div class="stat-card"><div class="card-kicker">02</div><div class="stat-label" style="margin-top:10px">Cada pessoa recebe seu papel em segredo.</div></div><div class="stat-card"><div class="card-kicker">03</div><div class="stat-label" style="margin-top:10px">Leia, desconfie, denuncie e vote.</div></div></div></section>`, { secondary: `<button class="btn-ghost btn-small" data-action="join-room">SALA</button>` });
}

function renderLocations() {
  const locations = loadLocations();
  return baseShell(`<section class="screen-heading"><div><div class="eyebrow">CADASTRO PERMANENTE</div><h1>Meus locais<br>e QR Codes</h1><p>Os IDs abaixo não mudam quando você edita o nome do ambiente. O mesmo código pode voltar para a partida seguinte.</p></div><button class="btn-primary" data-action="new-location">+ NOVO LOCAL</button></section>
  <section class="panel"><div class="section-title"><div><h2>Adicionar ambiente</h2><p>Cadastre um nome simples e imprima quando todos estiverem prontos.</p></div><span class="badge active">${locations.filter((location) => location.active).length} ATIVOS</span></div><div class="form-actions" style="margin-top:0"><div class="field" style="flex:1"><label for="new-location-name">Nome do local</label><input id="new-location-name" placeholder="Ex.: ÁREA DE CHURRASQUEIRA" /></div><button class="btn-secondary" data-action="create-location" style="align-self:end">CADASTRAR</button></div></section>
  <section class="panel"><div class="section-title"><div><h2>Biblioteca de códigos</h2><p>Marque locais específicos ou deixe tudo desmarcado para gerar todos os ativos. Nenhum código é recriado na reimpressão.</p></div><div class="hero-actions" style="margin:0"><button class="btn-ghost btn-small" data-action="generate-missing">GERAR QR CODES</button><button class="btn-secondary btn-small" data-action="print-selected">GERAR PDF</button></div></div><div class="location-list">${locations.length ? locations.map(renderLocationCard).join('') : `<div class="empty">Nenhum local cadastrado. Comece adicionando o primeiro ambiente da casa.</div>`}</div></section>`, { back: { action: 'home', label: 'início' } });
}
function renderLocationCard(location) {
  return `<article class="location-card" data-location-card="${escapeHtml(location.id)}"><div class="location-main"><div class="location-name-line"><h3>${escapeHtml(location.name)}</h3><span class="badge ${location.active ? 'active' : 'off'}">${location.active ? 'ATIVO' : 'DESATIVADO'}</span></div><div class="location-meta">ID ${escapeHtml(location.id)}<br>cadastrado em ${formatDate(location.createdAt)}</div><div class="location-actions"><label class="badge" style="gap:6px;background:rgba(255,255,255,.05);cursor:pointer"><input type="checkbox" data-print-id="${escapeHtml(location.id)}" ${selectedPrintIds.has(location.id) ? 'checked' : ''} style="accent-color:var(--amber)"> imprimir</label><button class="btn-ghost btn-small" data-action="view-qr" data-id="${escapeHtml(location.id)}">VISUALIZAR</button><button class="btn-ghost btn-small" data-action="edit-location" data-id="${escapeHtml(location.id)}">EDITAR</button><button class="btn-small ${location.active ? 'btn-danger' : 'btn-success'}" data-action="toggle-location" data-id="${escapeHtml(location.id)}">${location.active ? 'DESATIVAR' : 'REATIVAR'}</button></div></div><div class="qr-mini" id="qr-${escapeHtml(location.id)}" aria-label="QR Code de ${escapeHtml(location.name)}"></div></article>`;
}
function hydrateLocationQrs() { loadLocations().forEach((location) => { const container = document.querySelector(`#qr-${CSS.escape(location.id)}`); if (container) renderQrCode(container, location.qrToken, 78); }); }

function renderSetup() {
  const locations = loadLocations();
  const selectedCount = setup.locationIds?.length || Math.min(4, locations.filter((location) => location.active).length);
  const chosenIds = setup.locationIds || locations.filter((location) => location.active).slice(0, selectedCount).map((location) => location.id);
  setup.locationIds = chosenIds;
  writeJson(SETUP_KEY, setup);
  const active = locations.filter((location) => location.active);
  const locationRows = active.map((location) => `<label class="select-location"><input type="checkbox" data-setup-location="${escapeHtml(location.id)}" ${chosenIds.includes(location.id) ? 'checked' : ''}><span class="location-name">${escapeHtml(location.name)}</span><span class="location-id">${escapeHtml(location.id.slice(-8))}</span></label>`).join('');
  return baseShell(`<section class="screen-heading"><div><div class="eyebrow">NOVA OPERAÇÃO · CONFIGURAÇÃO</div><h1>Prepare a partida.</h1><p>Defina as regras antes de começar. Depois do início, o sistema assume cronômetro, missões, reuniões e resultado.</p></div><span class="badge alert">ETAPA 01 / 02</span></section>
  <form class="panel" id="setup-form"><div class="section-title"><div><h2>Parâmetros da operação</h2><p>Os valores iniciais foram pensados para 6 pessoas em uma casa.</p></div></div><div class="form-grid">
    ${fieldNumber('participants', 'Participantes', setup.participants, 4, 30)}
    ${fieldNumber('killers', 'Assassinos', setup.killers, 1, 10)}
    ${fieldNumber('police', 'Policiais', setup.police, 0, 10)}
    ${fieldNumber('missionsPerPlayer', 'Missões por pessoa', setup.missionsPerPlayer, 1, 20)}
    ${fieldNumber('minMissionsForVote', 'Mínimo para votar', setup.minMissionsForVote, 0, 20)}
    ${fieldNumber('durationMinutes', 'Duração total (min)', setup.durationMinutes, 1, 240)}
    ${fieldNumber('discussionSeconds', 'Discussão (seg)', setup.discussionSeconds, 15, 1800)}
    ${fieldNumber('votingSeconds', 'Votação (seg)', setup.votingSeconds, 15, 900)}
    ${fieldNumber('collectiveGoal', 'Meta coletiva', setup.collectiveGoal, 1, 200)}
    ${fieldNumber('arrestsPerPolice', 'Prisões por policial', setup.arrestsPerPolice, 0, 10)}
  </div><div class="notice info" id="setup-validation" style="margin-top:15px">Informe a quantidade de participantes. Os nomes serão escolhidos por cada pessoa no lobby da sala.</div>
  <div class="section-title" style="margin-top:25px"><div><h2>Locais desta partida</h2><p>${chosenIds.length} de ${active.length} locais ativos selecionados. Você pode usar quantos quiser nesta rodada.</p></div><div class="hero-actions" style="margin:0"><button type="button" class="btn-ghost btn-small" data-action="select-all-setup-locations" ${active.length ? '' : 'disabled'}>SELECIONAR TODOS</button><button type="button" class="btn-ghost btn-small" data-action="clear-setup-locations">LIMPAR</button><button type="button" class="btn-ghost btn-small" data-action="locations">GERENCIAR LOCAIS</button></div></div><div class="location-select-list">${locationRows || `<div class="empty">Nenhum local ativo. Cadastre ambientes antes de continuar.</div>`}</div>
  <div class="form-actions"><button type="button" class="btn-ghost" data-action="home">CANCELAR</button><div class="right"><button type="button" class="btn-primary" data-action="go-lobby">CRIAR SALA →</button></div></div></form>`, { back: { action: 'home', label: 'início' } });
}
function fieldNumber(key, label, value, min, max) { return `<div class="field"><label for="${key}">${label}</label><input id="${key}" data-config-key="${key}" type="number" min="${min}" max="${max}" value="${escapeHtml(value)}" required></div>`; }

function renderLobby() {
  if (!room) return baseShell(`<section class="winner-card" style="margin-top:46px"><div class="eyebrow">CONVITE DE SALA</div><h1 style="font-size:30px">Conectando à operação…</h1><p>Aguarde a sincronização desta sala. Se você ainda não configurou o Firebase, abra o link no mesmo navegador que criou a partida.</p></section>`, { back: { action: 'home', label: 'início' } });
  const players = Object.values(room.participants || {});
  const joinedCount = players.filter((player) => player.joined).length;
  const hasStarted = room.status !== 'lobby';
  return baseShell(`<section class="screen-heading"><div><div class="eyebrow">SALA DE OPERAÇÃO</div><h1>${hasStarted ? 'A operação está em curso.' : 'Entre na sua identidade.'}</h1><p>${hasStarted ? 'A partida já começou. Abra a tela individual do participante.' : 'Cada pessoa escolhe o próprio nome nesta tela. O sorteio só acontece quando todos estiverem presentes.'}</p></div><span class="badge ${hasStarted ? 'success' : 'alert'}">${hasStarted ? 'EM ANDAMENTO' : `${joinedCount}/${players.length} PRESENTES`}</span></section>
  <section class="invite-box"><div><div class="card-kicker">LINK DA SALA · COMPARTILHE COM TODOS</div><div class="invite-code" style="font-size:15px;letter-spacing:0;word-break:break-all">${escapeHtml(inviteUrl())}</div><div class="helper" style="margin-top:8px">Todos, inclusive quem criou a sala, entram por este mesmo link.</div></div><button class="btn-secondary" data-action="copy-invite">COMPARTILHAR LINK</button></section>
  <section class="panel"><div class="section-title"><div><h2>Quem está entrando?</h2><p>Cada participante digita o próprio nome e ocupa uma vaga disponível.</p></div><span class="badge active">${joinedCount}/${players.length} ENTRARAM</span></div>${!hasStarted ? `<div class="form-actions" style="margin-top:0"><div class="field" style="flex:1"><label for="join-player-name">Seu nome</label><input id="join-player-name" placeholder="Digite seu nome"></div><button class="btn-primary" data-action="join-as" style="align-self:end">ENTRAR NA SALA</button></div>` : ''}<div class="player-list" style="margin-top:14px">${players.map((player, index) => `<article class="player-card"><div><span class="player-index">${String(index + 1).padStart(2, '0')}</span> <span class="player-name">${player.joined ? escapeHtml(player.name) : 'Vaga disponível'}</span></div><span class="badge ${player.joined ? 'success' : 'off'}">${player.joined ? 'ENTROU' : 'AGUARDANDO'}</span></article>`).join('')}</div><div class="notice warning" style="margin-top:14px">Sem autenticação, a privacidade dos papéis é visual. Em produção, configure as regras do Firebase para restringir acesso por sala e participante.</div><div class="form-actions"><button class="btn-ghost" data-action="home">SAIR DA SALA</button>${hasStarted ? '' : `<button class="btn-primary" data-action="begin-room" ${joinedCount < players.length ? 'disabled' : ''}>INICIAR QUANDO TODOS ENTRAREM</button>`}</div></section>`, { back: { action: 'home', label: 'início' } });
}

function renderPlayer() {
  if (!room || !currentPlayer()) return renderLobby();
  const player = currentPlayer();
  const progress = missionProgress(player);
  const locationNames = activeRoomLocations();
  const victory = evaluateVictory(room);
  if (room.status === 'finished' || victory.winner) return renderFinished(victory);
  const critical = room.remainingMs < 120000;
  return baseShell(`<section class="game-topbar"><div><button class="back-link" data-action="lobby">← sala ${escapeHtml(room.id)}</button><div class="game-room">${room.status === 'meeting' ? 'REUNIÃO ATIVA' : 'OPERAÇÃO EM CURSO'} · ${escapeHtml(player.name)}</div></div><div class="timer ${critical ? 'critical' : ''}" data-timer>${formatTime(room.remainingMs)}</div></section>
  <section class="player-hero"><div class="eyebrow">TELA INDIVIDUAL · ${escapeHtml(player.name)}</div><h1>Fique atento ao que<br>não está sendo dito.</h1><div class="role-box"><div><div class="card-kicker">SEU PERSONAGEM</div><div class="role-text ${roleRevealed ? '' : 'hidden'}" data-role-text>${roleRevealed ? roleLabel(player.role) : 'PERSONAGEM OCULTO'}</div></div><button class="btn-ghost btn-small" data-action="toggle-role">${roleRevealed ? 'OCULTAR' : 'REVELAR'}</button></div><div class="progress-wrap"><div class="progress-label"><span>PROGRESSO INDIVIDUAL</span><span>${progress.completed}/${progress.total}</span></div><div class="progress-track"><div class="progress-bar" style="width:${progress.percent}%"></div></div></div></section>
  ${player.lastNotice ? `<div class="notice ${player.alive ? 'warning' : 'danger'}" style="margin-top:14px">${escapeHtml(player.lastNotice)}</div>` : ''}
  ${room.status === 'meeting' ? renderMeeting(room, player) : `<section class="panel" style="margin-top:14px"><div class="section-title"><div><div class="card-kicker">MISSÕES EXCLUSIVAMENTE POR QR CODE</div><h2>Rotas de evidência</h2><p>Abra uma missão e leia o código físico no local indicado.</p></div><span class="badge ${progress.completed === progress.total ? 'success' : 'alert'}">${progress.completed === progress.total ? 'TODAS OK' : `${progress.total - progress.completed} PENDENTES`}</span></div><div class="mission-grid">${player.alive ? player.missions.map((mission, index) => renderMissionCard(mission, index, locationNames)).join('') : `<div class="empty">Você foi eliminado. Esta tela permanece disponível apenas para consultar o resultado da operação.</div>`}</div></section>
  ${player.alive ? `<section class="panel"><div class="section-title"><div><div class="card-kicker">AÇÕES COMPATÍVEIS COM SEU PAPEL</div><h2>Intervenções</h2><p>Algumas ações pausam a operação e iniciam uma reunião.</p></div></div><div class="action-grid">${renderPlayerActions(player)}</div></section>` : ''}`}
  <details class="admin-drawer" ${room.status === 'meeting' ? 'open' : ''}><summary>Menu secundário da sala</summary><div class="admin-actions"><button class="btn-ghost btn-small" data-action="toggle-pause">${room.status === 'paused' ? 'RETOMAR' : 'PAUSAR'} PARTIDA</button><button class="btn-danger btn-small" data-action="end-room">ENCERRAR PARTIDA</button><button class="btn-ghost btn-small" data-action="clear-notice">LIMPAR AVISO DA MINHA TELA</button></div></details>`, { back: { action: 'lobby', label: 'sala' } });
}
function renderMissionCard(mission, index) { const done = mission.status === 'completed'; return `<button class="mission-card ${done ? 'completed' : 'pending'}" data-action="open-mission" data-id="${escapeHtml(mission.id)}" ${done ? 'disabled' : ''}><div style="text-align:left"><div class="mission-number">MISSÃO ${String(index + 1).padStart(2, '0')}</div><div class="mission-name">${escapeHtml(missionLocationName(mission))}</div></div><div class="mission-status">${done ? '✓ CONCLUÍDA' : 'PENDENTE'} ${done ? '' : '↗'}</div></button>`; }
function renderPlayerActions(player) { const actions = []; if (player.role === 'killer') actions.push(`<button class="action-card danger" data-action="murder"><strong>ASSASSINAR</strong><small>Escolha um alvo vivo e não detido.</small></button>`); if (player.role === 'police' && player.arrestsRemaining > 0) actions.push(`<button class="action-card warn" data-action="arrest"><strong>PRENDER</strong><small>${player.arrestsRemaining} prisão(ões) disponível(is).</small></button>`); if (player.role === 'police' && player.arrestsRemaining <= 0) actions.push(`<button class="action-card" disabled><strong>PRENDER</strong><small>Sem prisões disponíveis.</small></button>`); actions.push(`<button class="action-card safe" data-action="report-body"><strong>DENUNCIAR CORPO</strong><small>Qualquer jogador vivo pode iniciar uma reunião.</small></button>`); return actions.join(''); }

function renderMeeting(state, player) {
  const meeting = state.meeting;
  const seconds = meetingSecondsLeft(state);
  const canVote = canPlayerVote(state, player.id);
  const alreadyVoted = Boolean(meeting.votes?.[player.id]);
  const target = meeting.targetId ? state.participants[meeting.targetId] : null;
  let inner = '';
  if (meeting.phase === 'discussion') inner = `<div class="notice warning">A discussão está aberta. O cronômetro da operação está pausado e todas as ações foram bloqueadas.</div><button class="btn-primary btn-block" style="margin-top:12px" data-action="advance-meeting">IR PARA VOTAÇÃO</button>`;
  if (meeting.phase === 'voting') {
    if (!canVote) inner = `<div class="notice danger">Você ainda não atingiu o mínimo de missões ou está temporariamente inelegível para votar.</div>`;
    else if (alreadyVoted) inner = `<div class="notice success">Seu voto secreto foi registrado. Aguarde o restante da sala.</div>`;
    else if (meeting.type === 'arrest') inner = `<div class="vote-grid"><button class="vote-button" data-action="vote" data-choice="yes"><span>SIM · confirmar prisão</span><strong>→</strong></button><button class="vote-button" data-action="vote" data-choice="no"><span>NÃO · liberar detido</span><strong>→</strong></button><button class="vote-button" data-action="vote" data-choice="abstain"><span>ABSTENÇÃO</span><strong>→</strong></button></div>`;
    else inner = `<div class="helper" style="margin-bottom:8px">Escolha um participante vivo. O voto individual nunca aparece no resultado.</div><div class="vote-grid">${Object.values(state.participants).filter((candidate) => candidate.alive).map((candidate) => `<button class="vote-button" data-action="vote" data-choice="${escapeHtml(candidate.id)}"><span>${escapeHtml(candidate.name)}</span><strong>→</strong></button>`).join('')}<button class="vote-button" data-action="vote" data-choice="abstain"><span>ABSTENÇÃO</span><strong>→</strong></button></div>`;
  }
  if (meeting.phase === 'result') inner = renderMeetingResult(meeting, target);
  return `<section class="meeting-card" style="margin-top:14px"><div class="meeting-head"><div><div class="card-kicker">REUNIÃO · ${meeting.type === 'arrest' ? 'PRISÃO' : 'DENÚNCIA DE CORPO'}</div><h2>${meetingPhaseLabel(meeting)}</h2></div><div class="meeting-countdown">${formatTime(seconds * 1000)}</div></div>${target ? `<div class="notice info" style="margin-top:13px">Detido: <strong>${escapeHtml(target.name)}</strong>. A prisão não encerra a partida sem maioria de SIM.</div>` : ''}<div style="margin-top:14px">${inner}</div></section>`;
}
function renderMeetingResult(meeting, target) { if (!meeting.result) return '<div class="notice info">Apurando resultado agregado…</div>'; if (meeting.type === 'arrest') return `<div class="result-list"><div class="result-line"><span>SIM</span><strong>${meeting.result.yes}</strong></div><div class="result-line"><span>NÃO</span><strong>${meeting.result.no}</strong></div><div class="result-line"><span>ABSTENÇÃO</span><strong>${meeting.result.abstain}</strong></div></div><div class="notice ${meeting.result.eliminated ? 'danger' : 'success'}" style="margin-top:12px">${meeting.result.eliminated ? `${escapeHtml(target?.name || 'Participante')} foi eliminado.` : `${escapeHtml(target?.name || 'Participante')} foi liberado.`}</div><button class="btn-primary btn-block" style="margin-top:12px" data-action="close-meeting">RETOMAR OPERAÇÃO</button>`; const entries = Object.entries(meeting.result.counts || {}).map(([id, count]) => `<div class="result-line"><span>${escapeHtml(room.participants[id]?.name || 'Participante')}</span><strong>${count}</strong></div>`).join(''); return `${entries || '<div class="notice info">Nenhum voto válido foi registrado.</div>'}<div class="notice ${meeting.result.eliminatedId ? 'danger' : 'success'}" style="margin-top:12px">${meeting.result.eliminatedId ? `${escapeHtml(room.participants[meeting.result.eliminatedId]?.name || 'Participante')} foi eliminado por maioria.` : 'Ninguém recebeu maioria absoluta. A operação continua.'}</div><button class="btn-primary btn-block" style="margin-top:12px" data-action="close-meeting">RETOMAR OPERAÇÃO</button>`; }
function hydrateMeetingResult() { /* resultado já é renderizado a partir do estado sincronizado */ }
function renderFinished(result) { const killerWin = (room.winner || result.winner) === 'killers'; return baseShell(`<section class="winner-card" style="margin-top:46px"><div class="eyebrow">RELATÓRIO FINAL · ${escapeHtml(room.id)}</div><div style="font-size:48px;margin-top:15px">${killerWin ? '◈' : '✦'}</div><h1>${killerWin ? 'ASSASSINOS' : 'SOBREVIVENTES'}</h1><p>${escapeHtml(result.reason || 'A operação foi encerrada.')}</p><div class="stats-grid" style="text-align:left"><div class="stat-card"><div class="stat-value">${result.survivorMissions || 0}</div><div class="stat-label">missões de sobreviventes</div></div><div class="stat-card"><div class="stat-value">${formatTime(room.remainingMs)}</div><div class="stat-label">tempo restante</div></div><div class="stat-card"><div class="stat-value">${Object.values(room.participants).filter((item) => item.alive).length}</div><div class="stat-label">participantes vivos</div></div></div><div class="hero-actions" style="justify-content:center"><button class="btn-primary" data-action="new-game">NOVA OPERAÇÃO</button><button class="btn-ghost" data-action="home">VOLTAR AO INÍCIO</button></div></section>`, { back: { action: 'home', label: 'início' } }); }

function bindActions() {
  document.querySelectorAll('[data-action]').forEach((element) => element.addEventListener('click', handleAction));
  document.querySelectorAll('[data-config-key]').forEach((input) => input.addEventListener('input', () => { setup[input.dataset.configKey] = Number(input.value); if (input.dataset.configKey === 'participants') renderSetup(); }));
  document.querySelectorAll('[data-setup-location]').forEach((input) => input.addEventListener('change', () => { setup.locationIds = [...document.querySelectorAll('[data-setup-location]:checked')].map((item) => item.dataset.setupLocation); writeJson(SETUP_KEY, setup); }));
  document.querySelectorAll('[data-print-id]').forEach((input) => input.addEventListener('change', () => { if (input.checked) selectedPrintIds.add(input.dataset.printId); else selectedPrintIds.delete(input.dataset.printId); }));
  if (screen === 'player') {
    document.addEventListener('visibilitychange', onVisibilityChange, { once: true });
    window.addEventListener('blur', hideRoleOnBlur, { once: true });
  }
}
async function handleAction(event) {
  const element = event.currentTarget;
  const action = element.dataset.action;
  if (action === 'home') return navigate('/');
  if (action === 'locations') return navigate('/locais');
  if (action === 'start-game') { setup = { ...DEFAULT_CONFIG, ...readJson(SETUP_KEY, {}) }; return navigate('/partida'); }
  if (action === 'new-game') { room = null; currentPlayerId = null; localStorage.removeItem(ROOM_KEY); localStorage.removeItem(PLAYER_KEY); return navigate('/partida'); }
  if (action === 'join-room') return renderJoinModal();
  if (action === 'new-location') { document.querySelector('#new-location-name')?.focus(); return; }
  if (action === 'create-location') return createLocationFromForm();
  if (action === 'generate-missing') return generateMissingQrs();
  if (action === 'print-selected') return printSelected();
  if (action === 'view-qr') return openQrModal(findLocation(element.dataset.id));
  if (action === 'edit-location') return editLocation(element.dataset.id);
  if (action === 'toggle-location') return toggleLocation(element.dataset.id);
  if (action === 'select-all-setup-locations') return selectAllSetupLocations();
  if (action === 'clear-setup-locations') return clearSetupLocations();
  if (action === 'go-lobby') return createRoomFromSetup();
  if (action === 'copy-room') { await navigator.clipboard?.writeText(room.id); return toast('Código da sala copiado.', 'success'); }
  if (action === 'copy-invite') { const link = inviteUrl(); if (navigator.share) { try { await navigator.share({ title: 'OPERAÇÃO: INFILTRADO', text: 'Entre na sala da operação pelo seu celular.', url: link }); } catch { /* compartilhamento cancelado */ } } else { await navigator.clipboard?.writeText(link); toast('Link da sala copiado.', 'success'); } return; }
  if (action === 'begin-room') return beginRoom();
  if (action === 'join-as') return joinAsParticipant();
  if (action === 'choose-player') { currentPlayerId = element.dataset.id; localStorage.setItem(PLAYER_KEY, currentPlayerId); roleRevealed = false; if (room?.participants?.[currentPlayerId]) room.participants[currentPlayerId].joined = true; saveRoom(); const everyoneJoined = Object.values(room.participants).every((player) => player.joined); if (everyoneJoined) return beginRoom(); toast('Você entrou na sala. Aguardando os demais participantes.', 'success'); return render(); }
  if (action === 'lobby') return navigate(`/sala/${room?.id || ''}`);
  if (action === 'toggle-role') { roleRevealed = !roleRevealed; return render(); }
  if (action === 'open-mission') return openMissionModal(element.dataset.id);
  if (action === 'murder') return openTargetModal('murder');
  if (action === 'arrest') return openTargetModal('arrest');
  if (action === 'report-body') return doReportBody();
  if (action === 'advance-meeting') { room.meeting.phase = 'voting'; room.meeting.phaseEndsAt = Date.now() + Number(room.config.votingSeconds) * 1000; saveRoom(); return render(); }
  if (action === 'vote') return doVote(element.dataset.choice);
  if (action === 'close-meeting') { closeMeeting(room); saveRoom(); return render(); }
  if (action === 'toggle-pause') return togglePause();
  if (action === 'end-room') { if (confirm('Encerrar a partida agora?')) { room.status = 'finished'; room.winner = 'survivors'; addEvent(room, 'manual-finish', currentPlayerId, Date.now(), {}); saveRoom(); render(); } return; }
  if (action === 'clear-notice') { if (currentPlayer()) currentPlayer().lastNotice = null; saveRoom(); return render(); }
}
function createLocationFromForm() { const input = document.querySelector('#new-location-name'); try { createLocation(input?.value); toast('Local cadastrado com QR Code permanente.', 'success'); render(); } catch (error) { toast(error.message, 'error'); } }
function generateMissingQrs() { const locations = loadLocations(); let count = 0; locations.forEach((location) => { if (!location.qrToken) { location.qrToken = `infiltrado:local:${crypto.randomUUID?.() || Math.random().toString(36).slice(2)}`; count += 1; } }); saveLocations(locations); toast(count ? `${count} QR Code(s) gerado(s).` : 'Todos os locais já possuem QR Code permanente.', count ? 'success' : ''); render(); }
function printSelected() { const allActive = activeLocations(); const selected = allActive.filter((location) => selectedPrintIds.has(location.id)); const locations = selected.length ? selected : allActive; if (!locations.length) return toast('Cadastre pelo menos um local ativo antes de gerar o PDF.', 'error'); if (!selected.length) toast('Nenhum local foi marcado; todos os locais ativos serão incluídos.', 'success'); openPrintChoiceModal(locations); }
function editLocation(id) { const location = findLocation(id); const name = prompt('Novo nome do local:', location?.name || ''); if (name && name.trim()) { try { updateLocation(id, name); toast('Nome atualizado. O QR Code permaneceu o mesmo.', 'success'); render(); } catch (error) { toast(error.message, 'error'); } } }
function toggleLocation(id) { const location = findLocation(id); if (!location) return; setLocationActive(id, !location.active); toast(location.active ? 'Local desativado para novas partidas.' : 'Local reativado.', 'success'); render(); }
function selectAllSetupLocations() { setup.locationIds = activeLocations().map((location) => location.id); writeJson(SETUP_KEY, setup); toast(`${setup.locationIds.length} local(is) selecionado(s) para esta rodada.`, 'success'); render(); }
function clearSetupLocations() { setup.locationIds = []; writeJson(SETUP_KEY, setup); render(); }
function createRoomFromSetup() { setup.locationIds = [...document.querySelectorAll('[data-setup-location]:checked')].map((input) => input.dataset.setupLocation); writeJson(SETUP_KEY, setup); const errors = validateSetup(); if (errors.length) { const box = document.querySelector('#setup-validation'); if (box) { box.className = 'notice danger'; box.textContent = errors.join(' '); } toast(errors[0], 'error'); return; } const playerNames = Array.from({ length: Number(setup.participants) }, (_, index) => `Participante ${index + 1}`); room = createRoomState(setup, playerNames, setup.locationIds); currentPlayerId = null; localStorage.removeItem(PLAYER_KEY); writeJson(ROOM_KEY, room); subscribeFirebase(room.id); saveRoom(); navigate(`/sala/${room.id}`); }
function validateSetup() { return validateConfig(setup, activeLocations().filter((location) => setup.locationIds?.includes(location.id)).length); }
function joinAsParticipant() { if (!room || room.status !== 'lobby') return toast('Esta sala já iniciou.', 'error'); const input = document.querySelector('#join-player-name'); const name = input?.value.trim(); if (!name) return toast('Digite seu nome para entrar.', 'error'); const alreadyUsed = Object.values(room.participants).some((player) => player.joined && player.name.toLowerCase() === name.toLowerCase()); if (alreadyUsed) return toast('Esse nome já entrou na sala. Escolha outro.', 'error'); const slot = Object.values(room.participants).find((player) => !player.joined); if (!slot) return toast('Todas as vagas já foram preenchidas.', 'error'); slot.name = name; slot.joined = true; currentPlayerId = slot.id; localStorage.setItem(PLAYER_KEY, currentPlayerId); saveRoom(); if (Object.values(room.participants).every((player) => player.joined)) return beginRoom(); toast('Você entrou na sala. Aguardando os demais participantes.', 'success'); render(); }
function beginRoom() { if (!room) return; const everyoneJoined = Object.values(room.participants).every((player) => player.joined); if (!everyoneJoined) return toast('A partida só começa quando todos escolherem seus nomes.', 'error'); startRoom(room); saveRoom(); navigate(`/jogador/${currentPlayerId || room.hostId}`); }
function doReportBody() { prepareMeetingAlerts(); const result = reportBodySafe(); if (!result.ok) return toast(result.message, 'error'); saveRoom(); toast(result.message, 'success'); render(); }
function reportBodySafe() { return reportBody(room, currentPlayerId); }
function openTargetModal(type) { prepareMeetingAlerts(); const targets = type === 'murder' ? eligibleMurderTargets(room, currentPlayerId) : eligibleArrestTargets(room, currentPlayerId); const title = type === 'murder' ? 'Escolha uma vítima' : 'Escolha um suspeito'; openModal(title, `<div class="helper" style="margin-bottom:10px">${type === 'murder' ? 'A ação será registrada imediatamente após a confirmação.' : 'A prisão pausa o cronômetro e inicia um alerta para todos.'}</div><div class="option-list">${targets.map((target) => `<button class="option-button" data-modal-action="target" data-target-id="${escapeHtml(target.id)}"><span>${escapeHtml(target.name)}</span><span>→</span></button>`).join('')}</div>`, `<button class="btn-ghost" data-modal-action="close">CANCELAR</button>`); document.querySelectorAll('[data-modal-action="target"]').forEach((button) => button.addEventListener('click', () => { const result = type === 'murder' ? applyMurder(room, currentPlayerId, button.dataset.targetId) : applyArrest(room, currentPlayerId, button.dataset.targetId); closeModal(); if (!result.ok) toast(result.message, 'error'); else { saveRoom(); toast(result.message, 'success'); render(); } })); }
function openMissionModal(missionId) { const player = currentPlayer(); const mission = player?.missions.find((item) => item.id === missionId); const location = findLocation(mission?.locationId); if (!mission || !location) return; openModal(`Missão ${missionLocationName(mission)}`, `<div class="notice info">Vá até <strong>${escapeHtml(location.name)}</strong> e leia o QR Code físico. Se não houver impressão, digite manualmente o código que foi escrito neste local.</div><div class="scanner-box" id="qr-reader" style="margin-top:12px">Câmera aguardando permissão…</div><div class="token-box"><div class="field"><label for="manual-token">Código manual do local</label><input id="manual-token" placeholder="Digite o código escrito no local" /><small>Você também pode ler o QR Code quando ele estiver disponível.</small></div><button class="btn-secondary btn-block" style="margin-top:9px" data-modal-action="manual-scan">VALIDAR CÓDIGO</button></div>`, `<button class="btn-ghost" data-modal-action="close">FECHAR</button>`); startQrReader({ elementId: 'qr-reader', onScan: (token) => finishMissionScan(missionId, token), onError: (message) => { const target = document.querySelector('#qr-reader'); if (target) target.textContent = message; } }).then((scanner) => { qrScanner = scanner; }); document.querySelector('[data-modal-action="manual-scan"]')?.addEventListener('click', () => finishMissionScan(missionId, document.querySelector('#manual-token')?.value)); }
function finishMissionScan(missionId, token) { const result = verifyMissionScan(room, currentPlayerId, missionId, token); closeModal(); if (!result.ok) return toast(result.message, 'error'); saveRoom(); const victory = finishIfNeeded(room); saveRoom(); toast(result.message, 'success'); render(); if (victory.winner) toast(`Vitória dos ${victory.winner === 'killers' ? 'assassinos' : 'sobreviventes'}!`, 'success'); }
function resolveMeetingWhenComplete() { if (!room?.meeting || room.meeting.phase !== 'voting') return false; const voters = eligibleVoters(room); if (!voters.length || !voters.every((voter) => room.meeting.votes?.[voter.id])) return false; room.meeting.phaseEndsAt = Date.now(); const changed = advanceMeeting(room, Date.now()); if (changed.changed) { finishIfNeeded(room); saveRoom(); } return changed.changed; }
function doVote(choice) { const meeting = room.meeting; if (!meeting || meeting.phase !== 'voting') return; const result = submitVote(room, currentPlayerId, choice); if (!result.ok) return toast(result.message, 'error'); saveRoom(); const resolved = resolveMeetingWhenComplete(); toast(resolved ? 'Todos votaram. Resultado apurado.' : 'Voto secreto registrado.', 'success'); render(); }
function togglePause() { if (!room) return; if (room.status === 'paused') { room.status = 'running'; room.updatedAt = Date.now(); } else if (room.status === 'running') { tickRoom(room); room.status = 'paused'; room.pausedAt = Date.now(); } saveRoom(); render(); }
function onVisibilityChange() { if (document.visibilityState !== 'visible') { roleRevealed = false; render(); } }
function hideRoleOnBlur() { roleRevealed = false; render(); }

function openModal(title, body, footer = '') { closeModal(); const wrapper = document.createElement('div'); wrapper.className = 'modal-backdrop'; wrapper.id = 'modal-root'; wrapper.innerHTML = `<section class="modal" role="dialog" aria-modal="true"><div class="modal-head"><h2>${escapeHtml(title)}</h2><button class="close-modal" data-modal-action="close" aria-label="Fechar">×</button></div><div class="modal-body">${body}</div>${footer ? `<div class="modal-foot">${footer}</div>` : ''}</section>`; document.body.appendChild(wrapper); wrapper.addEventListener('click', (event) => { if (event.target === wrapper) closeModal(); }); wrapper.querySelectorAll('[data-modal-action="close"]').forEach((button) => button.addEventListener('click', closeModal)); }
function closeModal() { if (qrScanner) { stopQrReader(qrScanner); qrScanner = null; } document.querySelector('#modal-root')?.remove(); }
function renderJoinModal() { openModal('Entrar em uma sala', `<div class="field"><label for="join-code">Código da sala</label><input id="join-code" placeholder="EX.: 8K3P9A" style="text-transform:uppercase"></div><div class="field" style="margin-top:12px"><label for="join-name">Seu nome</label><input id="join-name" placeholder="Como você será chamado na operação"></div>`, `<button class="btn-ghost" data-modal-action="close">CANCELAR</button><button class="btn-primary" data-modal-action="join-confirm">ENTRAR</button>`); document.querySelector('[data-modal-action="join-confirm"]').addEventListener('click', () => { const code = document.querySelector('#join-code').value.trim().toUpperCase(); const name = document.querySelector('#join-name').value.trim(); if (!room || room.id !== code) return toast('No modo local, entre na sala criada neste navegador. Para vários celulares, configure o Firebase.', 'error'); const player = Object.values(room.participants).find((candidate) => candidate.name.toLowerCase() === name.toLowerCase()); if (!player) return toast('Nome não encontrado na sala.', 'error'); currentPlayerId = player.id; localStorage.setItem(PLAYER_KEY, player.id); closeModal(); navigate(`/jogador/${player.id}`); }); }
function openQrModal(location) { if (!location) return; openModal(location.name, `<div class="qr-modal-view" style="display:grid;place-items:center;background:#fff;border-radius:13px;padding:22px"><div id="qr-large"></div></div><div class="notice info" style="margin-top:12px">ID permanente: <span class="mono">${escapeHtml(location.id)}</span><br>Você pode reimprimir este mesmo código a qualquer momento.</div>`, `<button class="btn-primary" data-modal-action="close">FECHAR</button>`); renderQrCode(document.querySelector('#qr-large'), location.qrToken, 250); }
function openPrintChoiceModal(locations) { openModal('Formato da folha A4', `<div class="option-list"><button class="option-button" data-modal-action="print" data-columns="2"><span><strong>4 QR Codes por folha</strong><small style="display:block;color:var(--muted);margin-top:4px">Códigos maiores, recorte mais confortável.</small></span><span>→</span></button><button class="option-button" data-modal-action="print" data-columns="3"><span><strong>6 QR Codes por folha</strong><small style="display:block;color:var(--muted);margin-top:4px">Mais ambientes por página A4.</small></span><span>→</span></button></div>`, `<button class="btn-ghost" data-modal-action="close">CANCELAR</button>`); document.querySelectorAll('[data-modal-action="print"]').forEach((button) => button.addEventListener('click', async () => { closeModal(); try { await printLocationsPdf(locations, Number(button.dataset.columns)); toast('Arquivo de impressão preparado.', 'success'); } catch (error) { toast(error.message, 'error'); } })); }

window.addEventListener('popstate', () => { screen = routeToScreen(routePath(window.location.pathname)); render(); });
window.setInterval(() => {
  if (!room) return;
  if (room.status === 'running') {
    tickRoom(room);
    const victory = finishIfNeeded(room);
    if (victory.winner) toast(`Vitória dos ${victory.winner === 'killers' ? 'assassinos' : 'sobreviventes'}!`, 'success');
    saveRoom();
  } else if (room.status === 'meeting') {
    const changed = resolveMeetingWhenComplete() ? { changed: true } : advanceMeeting(room);
    if (changed.changed) saveRoom();
  }
  if (screen === 'player') render();
}, 1000);

seedIfNeeded();
screen = routeToScreen(routePath(window.location.pathname));
if (urlRoomId()) screen = 'lobby';
render();
