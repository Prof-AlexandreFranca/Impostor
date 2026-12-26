import { eligibleVoters, resolveMeeting, submitVote } from './game.js';

export function meetingPhaseLabel(meeting) {
  if (!meeting) return '';
  if (meeting.phase === 'discussion') return 'DISCUSSÃO';
  if (meeting.phase === 'voting') return 'VOTAÇÃO';
  return 'RESULTADO';
}

export function meetingSecondsLeft(state, now = Date.now()) {
  if (!state.meeting) return 0;
  return Math.max(0, Math.ceil((state.meeting.phaseEndsAt - now) / 1000));
}

export function advanceMeeting(state, now = Date.now()) {
  if (!state.meeting) return { changed: false };
  const meeting = state.meeting;
  if (now < meeting.phaseEndsAt) return { changed: false };
  if (meeting.phase === 'discussion') {
    meeting.phase = 'voting';
    meeting.phaseEndsAt = now + Number(state.config.votingSeconds) * 1000;
    return { changed: true, phase: 'voting' };
  }
  if (meeting.phase === 'voting') {
    resolveMeeting(state, now);
    return { changed: true, phase: 'result' };
  }
  return { changed: false };
}

export function canPlayerVote(state, playerId) {
  return eligibleVoters(state).some((player) => player.id === playerId);
}

export function castMeetingVote(state, playerId, choice) {
  return submitVote(state, playerId, choice);
}
