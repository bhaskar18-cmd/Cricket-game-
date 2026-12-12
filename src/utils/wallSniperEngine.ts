import {
  CoverPanel,
  HealthMode,
  ShotOutcome,
  SniperUnit,
  TeamId,
  UnitId,
  WallSize,
  WallSniperMode,
} from '../types/wallSniper';

export function createInitialWall(size: WallSize): CoverPanel[] {
  return Array.from({ length: size }, (_, idx) => ({
    slot: idx + 1,
    status: 'intact',
  }));
}

export function createUnits(mode: WallSniperMode, maxHp: HealthMode): SniperUnit[] {
  if (mode === '1v1') {
    return [
      {
        id: 'A1',
        label: 'You',
        shortTag: 'YOU',
        team: 'A',
        isAI: false,
        hp: maxHp,
        maxHp,
        slot: null,
        shotsFired: 0,
        hits: 0,
        eliminations: 0,
      },
      {
        id: 'B1',
        label: 'Ghost AI',
        shortTag: 'B1',
        team: 'B',
        isAI: true,
        hp: maxHp,
        maxHp,
        slot: null,
        shotsFired: 0,
        hits: 0,
        eliminations: 0,
      },
    ];
  }

  // 2v2 turn order: A1 -> B1 -> A2 -> B2
  return [
    {
      id: 'A1',
      label: 'You (A1)',
      shortTag: 'A1',
      team: 'A',
      isAI: false,
      hp: maxHp,
      maxHp,
      slot: null,
      shotsFired: 0,
      hits: 0,
      eliminations: 0,
    },
    {
      id: 'B1',
      label: 'Viper AI (B1)',
      shortTag: 'B1',
      team: 'B',
      isAI: true,
      hp: maxHp,
      maxHp,
      slot: null,
      shotsFired: 0,
      hits: 0,
      eliminations: 0,
    },
    {
      id: 'A2',
      label: 'Partner AI (A2)',
      shortTag: 'A2',
      team: 'A',
      isAI: true,
      hp: maxHp,
      maxHp,
      slot: null,
      shotsFired: 0,
      hits: 0,
      eliminations: 0,
    },
    {
      id: 'B2',
      label: 'Specter AI (B2)',
      shortTag: 'B2',
      team: 'B',
      isAI: true,
      hp: maxHp,
      maxHp,
      slot: null,
      shotsFired: 0,
      hits: 0,
      eliminations: 0,
    },
  ];
}

export function getTeamOccupiedSlots(
  units: SniperUnit[],
  team: TeamId,
  excludeUnitId?: UnitId
): number[] {
  return units
    .filter((u) => u.team === team && u.hp > 0 && u.id !== excludeUnitId && u.slot !== null)
    .map((u) => u.slot as number);
}

export function getEligibleRelocationSlots(
  wall: CoverPanel[],
  units: SniperUnit[],
  unit: SniperUnit
): number[] {
  const occupiedByTeammate = getTeamOccupiedSlots(units, unit.team, unit.id);
  const allIntactUnoccupied = wall
    .filter((p) => p.status === 'intact' && !occupiedByTeammate.includes(p.slot))
    .map((p) => p.slot);

  const differentSlots = allIntactUnoccupied.filter((slot) => slot !== unit.slot);
  return differentSlots.length > 0 ? differentSlots : allIntactUnoccupied;
}

export function pickRandomIntactSlot(
  wall: CoverPanel[],
  excludedSlots: number[] = []
): number | null {
  const candidates = wall
    .filter((p) => p.status === 'intact' && !excludedSlots.includes(p.slot))
    .map((p) => p.slot);
  if (candidates.length === 0) return null;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

export function chooseAIShotTarget(
  enemyWall: CoverPanel[],
  recentlyVacatedSlots: number[] = []
): number | null {
  const intact = enemyWall.filter((p) => p.status === 'intact').map((p) => p.slot);
  if (intact.length === 0) return null;

  // Prefer slots that were NOT just vacated by a 2-HP relocation on the previous turn
  const fresh = intact.filter((slot) => !recentlyVacatedSlots.includes(slot));
  const pool = fresh.length > 0 ? fresh : intact;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function getNextLivingTurnIndex(units: SniperUnit[], currentIndex: number): number {
  const count = units.length;
  for (let offset = 1; offset <= count; offset++) {
    const idx = (currentIndex + offset) % count;
    if (units[idx].hp > 0) {
      return idx;
    }
  }
  return currentIndex;
}

export function getWinningTeam(units: SniperUnit[]): TeamId | null {
  const aliveA = units.some((u) => u.team === 'A' && u.hp > 0);
  const aliveB = units.some((u) => u.team === 'B' && u.hp > 0);
  if (!aliveB && aliveA) return 'A';
  if (!aliveA && aliveB) return 'B';
  return null;
}

export interface ShotResolution {
  outcome: ShotOutcome;
  updatedUnits: SniperUnit[];
  updatedTargetWall: CoverPanel[];
  victim: SniperUnit | null;
  needsPlayerRelocate: boolean;
  autoRelocatedUnitId: UnitId | null;
  vacatedSlot: number | null;
}

export function resolveSniperShot(
  units: SniperUnit[],
  shooterId: UnitId,
  targetTeam: TeamId,
  targetSlot: number,
  targetWall: CoverPanel[],
  tick: number
): ShotResolution {
  const targetVictim =
    units.find((u) => u.team === targetTeam && u.hp > 0 && u.slot === targetSlot) ?? null;

  if (!targetVictim) {
    // Miss: mark panel CLEARED
    const updatedUnits = units.map((u) =>
      u.id === shooterId ? { ...u, shotsFired: u.shotsFired + 1 } : u
    );
    const updatedTargetWall = targetWall.map((p) =>
      p.slot === targetSlot
        ? { ...p, status: 'cleared' as const, lastEventTick: tick }
        : p
    );
    return {
      outcome: 'miss',
      updatedUnits,
      updatedTargetWall,
      victim: null,
      needsPlayerRelocate: false,
      autoRelocatedUnitId: null,
      vacatedSlot: null,
    };
  }

  const nextHp = Math.max(0, targetVictim.hp - 1);
  const eliminated = nextHp === 0;

  let updatedUnits = units.map((u) => {
    if (u.id === shooterId) {
      return {
        ...u,
        shotsFired: u.shotsFired + 1,
        hits: u.hits + 1,
        eliminations: eliminated ? u.eliminations + 1 : u.eliminations,
      };
    }
    if (u.id === targetVictim.id) {
      return {
        ...u,
        hp: nextHp,
      };
    }
    return u;
  });

  if (eliminated) {
    const updatedTargetWall = targetWall.map((p) =>
      p.slot === targetSlot
        ? {
            ...p,
            status: 'eliminated' as const,
            eliminatedUnitId: targetVictim.id,
            lastEventTick: tick,
          }
        : p
    );
    return {
      outcome: 'eliminated',
      updatedUnits,
      updatedTargetWall,
      victim: { ...targetVictim, hp: 0 },
      needsPlayerRelocate: false,
      autoRelocatedUnitId: null,
      vacatedSlot: null,
    };
  }

  // Non-lethal hit (2 HP -> 1 HP): panel stays intact, victim must relocate
  const updatedTargetWall = targetWall.map((p) =>
    p.slot === targetSlot ? { ...p, lastEventTick: tick } : p
  );

  // If the victim is the human player (A1), give them the 3-second relocation prompt
  if (!targetVictim.isAI) {
    return {
      outcome: 'hit',
      updatedUnits,
      updatedTargetWall,
      victim: { ...targetVictim, hp: nextHp },
      needsPlayerRelocate: true,
      autoRelocatedUnitId: null,
      vacatedSlot: targetSlot,
    };
  }

  // AI victim secretly relocates to an eligible intact panel on their wall
  const updatedVictim = updatedUnits.find((u) => u.id === targetVictim.id)!;
  const eligible = getEligibleRelocationSlots(updatedTargetWall, updatedUnits, updatedVictim);
  const nextSlot =
    eligible.length > 0
      ? eligible[Math.floor(Math.random() * eligible.length)]
      : updatedVictim.slot;

  updatedUnits = updatedUnits.map((u) =>
    u.id === targetVictim.id ? { ...u, slot: nextSlot } : u
  );

  return {
    outcome: 'hit',
    updatedUnits,
    updatedTargetWall,
    victim: { ...updatedVictim, slot: nextSlot },
    needsPlayerRelocate: false,
    autoRelocatedUnitId: targetVictim.id,
    vacatedSlot: targetSlot,
  };
}
