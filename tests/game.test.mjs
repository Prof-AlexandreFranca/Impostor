import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMurder,
  buildRoles,
  completeMission,
  createRoomState,
  evaluateVictory,
  openMeeting,
  resolveMeeting,
  startRoom,
  submitVote,
  validateConfig
} from '../game.js';

const config = {
  participants: 4,
  killers: 1,
  police: 1,
  missionsPerPlayer: 2,
  minMissionsForVote: 1,
  durationMinutes: 10,
  discussionSeconds: 30,
  votingSeconds: 30,
  collectiveGoal: 3,
  arrestsPerPolice: 1
};

const names = ['Ana', 'Bia', 'Caio', 'Duda'];
const locations = ['loc-a', 'loc-b', 'loc-c'];

const deterministic = () => 0.25;

test('valida combinações impossíveis antes de criar a sala', () => {
  assert.deepEqual(validateConfig({ ...config, killers: 4, police: 1 }, 3).includes('Assassinos e policiais não podem superar o total de participantes.'), true);
  assert.equal(validateConfig(config, 1).some((message) => message.includes('locais ativos')), true);
  assert.equal(validateConfig(config, 3).length, 0);
});

test('distribui papéis e missões sem repetir local na mesma pessoa', () => {
  const roles = buildRoles(config, deterministic);
  assert.equal(roles.length, 4);
  assert.equal(roles.filter((role) => role === 'killer').length, 1);
  const state = createRoomState(config, names, locations, 1000, deterministic);
  startRoom(state, 1000, deterministic);
  for (const player of Object.values(state.participants)) {
    assert.equal(player.missions.length, 2);
    assert.equal(new Set(player.missions.map((mission) => mission.locationId)).size, 2);
  }
});

test('conclui missão somente quando o local corresponde', () => {
  const state = createRoomState(config, names, locations, 1000, deterministic);
  startRoom(state, 1000);
  const player = Object.values(state.participants)[0];
  const mission = player.missions[0];
  assert.equal(completeMission(state, player.id, mission.id, 'loc-x').ok, false);
  assert.equal(completeMission(state, player.id, mission.id, mission.locationId, 1200).ok, true);
  assert.equal(player.completedMissions, 1);
  assert.equal(completeMission(state, player.id, mission.id, mission.locationId, 1300).ok, false);
});

test('assassinato elimina um alvo vivo e impede repetir alvo', () => {
  const state = createRoomState(config, names, locations, 1000, deterministic);
  startRoom(state, 1000);
  const killer = Object.values(state.participants).find((player) => player.role === 'killer');
  const target = Object.values(state.participants).find((player) => player.id !== killer.id);
  assert.equal(applyMurder(state, killer.id, target.id, 1200).ok, true);
  assert.equal(target.alive, false);
  assert.equal(applyMurder(state, killer.id, target.id, 1300).ok, false);
});

test('votação de corpo exige maioria absoluta para eliminar', () => {
  const state = createRoomState(config, names, locations, 1000, deterministic);
  startRoom(state, 1000);
  const players = Object.values(state.participants);
  const [actor, target, voter2, voter3] = players;
  for (const player of players) player.completedMissions = 1;
  openMeeting(state, 'body', actor.id, null, 1100);
  state.meeting.phase = 'voting';
  state.meeting.phaseEndsAt = 2000;
  assert.equal(submitVote(state, actor.id, target.id, 1200).ok, true);
  assert.equal(submitVote(state, voter2.id, target.id, 1200).ok, true);
  assert.equal(submitVote(state, voter3.id, 'abstain', 1200).ok, true);
  resolveMeeting(state, 2100);
  assert.equal(target.alive, false);
});

test('vitória dos sobreviventes ocorre quando todos os assassinos saem', () => {
  const state = createRoomState(config, names, locations, 1000, deterministic);
  startRoom(state, 1000);
  const killer = Object.values(state.participants).find((player) => player.role === 'killer');
  killer.alive = false;
  const result = evaluateVictory(state);
  assert.equal(result.winner, 'survivors');
});
