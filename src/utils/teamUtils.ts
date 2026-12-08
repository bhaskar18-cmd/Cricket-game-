import {
  GameMode,
  GameTeamMode,
  PlayerSide,
  TeamId,
  TeamPlayerSlot,
  TeamRosterPlayer,
} from '../types/game';
import { createDefaultCricketSlots } from './gameEngine';

export const TEAM_TURN_SEQUENCE: ReadonlyArray<{
  team: TeamId;
  slotIndex: 0 | 1;
  side: PlayerSide;
}> = [
  { team: 'A', slotIndex: 0, side: 'host' },
  { team: 'B', slotIndex: 0, side: 'guest' },
  { team: 'A', slotIndex: 1, side: 'host' },
  { team: 'B', slotIndex: 1, side: 'guest' },
];

export function buildTeamRosterPlayers(params: {
  mode: GameMode;
  slots?: TeamPlayerSlot[];
  hostName: string;
  guestName?: string;
}): TeamRosterPlayer[] {
  if (params.mode === 'solo') {
    return [
      {
        id: 'host',
        name: params.hostName || 'You',
        team: 'A',
        slotIndex: 0,
        isHost: true,
        isAI: false,
      },
      {
        id: 'ai-a2',
        name: 'AI Partner',
        team: 'A',
        slotIndex: 1,
        isHost: false,
        isAI: true,
      },
      {
        id: 'ai-b1',
        name: 'AI Bot 1',
        team: 'B',
        slotIndex: 0,
        isHost: false,
        isAI: true,
      },
      {
        id: 'ai-b2',
        name: 'AI Bot 2',
        team: 'B',
        slotIndex: 1,
        isHost: false,
        isAI: true,
      },
    ];
  }

  const slots =
    params.slots && params.slots.length === 4
      ? params.slots
      : createDefaultCricketSlots(params.hostName);

  return slots.map((slot) => {
    if (slot.playerId && slot.playerName) {
      return {
        id: slot.playerId,
        name: slot.playerName,
        team: slot.team,
        slotIndex: slot.slotIndex,
        isHost: slot.isHost,
        isAI: false,
      };
    }
    return {
      id: `ai-${slot.team.toLowerCase()}-${slot.slotIndex + 1}`,
      name: slot.team === 'A' ? 'Team A AI' : `Team B AI ${slot.slotIndex + 1}`,
      team: slot.team,
      slotIndex: slot.slotIndex,
      isHost: false,
      isAI: true,
    };
  });
}

export function getPlayerAtTurnSlot(
  teamPlayers: TeamRosterPlayer[] | undefined,
  turnSlotIndex: number
): TeamRosterPlayer | undefined {
  if (!teamPlayers || teamPlayers.length === 0) return undefined;
  const spec = TEAM_TURN_SEQUENCE[((turnSlotIndex % 4) + 4) % 4];
  return teamPlayers.find(
    (p) => p.team === spec.team && p.slotIndex === spec.slotIndex
  );
}

export function getTurnSideForSlot(turnSlotIndex: number): PlayerSide {
  return TEAM_TURN_SEQUENCE[((turnSlotIndex % 4) + 4) % 4].side;
}

export function advanceTurnSlotToSide(
  currentSlotIndex: number,
  targetSide: PlayerSide
): number {
  for (let step = 1; step <= 4; step++) {
    const idx = (currentSlotIndex + step) % 4;
    if (TEAM_TURN_SEQUENCE[idx].side === targetSide) {
      return idx;
    }
  }
  return targetSide === 'host' ? 0 : 1;
}

export function getLocalTeamSide(
  teamMode: GameTeamMode,
  teamPlayers: TeamRosterPlayer[] | undefined,
  localPlayerId: string,
  fallbackSide: PlayerSide
): PlayerSide {
  if (teamMode !== '2v2' || !teamPlayers) return fallbackSide;
  const found = teamPlayers.find((p) => p.id === localPlayerId);
  if (!found) return fallbackSide;
  return found.team === 'A' ? 'host' : 'guest';
}

export function getHumanPartnerOnTeam(
  teamPlayers: TeamRosterPlayer[] | undefined,
  team: TeamId,
  excludePlayerId?: string
): TeamRosterPlayer | undefined {
  if (!teamPlayers) return undefined;
  return teamPlayers.find(
    (p) => p.team === team && !p.isAI && p.id !== excludePlayerId
  );
}

export function hasHumanOnTeam(
  teamPlayers: TeamRosterPlayer[] | undefined,
  team: TeamId
): boolean {
  if (!teamPlayers) return false;
  return teamPlayers.some((p) => p.team === team && !p.isAI);
}
