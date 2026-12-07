import { AIDifficulty, BallLogEntry, HandNumber } from '../types/game';

const ALL_NUMS: HandNumber[] = [0, 1, 2, 3, 4, 5, 6];

function pickWeighted(weights: Record<HandNumber, number>): HandNumber {
  let total = 0;
  for (const n of ALL_NUMS) {
    total += Math.max(0.01, weights[n]);
  }
  let r = Math.random() * total;
  for (const n of ALL_NUMS) {
    r -= Math.max(0.01, weights[n]);
    if (r <= 0) return n;
  }
  return 4;
}

export function chooseAITossDecision(difficulty: AIDifficulty): 'host' | 'guest' {
  if (difficulty === 'casual') {
    return Math.random() < 0.5 ? 'guest' : 'host';
  }
  return Math.random() < 0.65 ? 'guest' : 'host';
}

export function chooseAINumber(params: {
  difficulty: AIDifficulty;
  aiRole: 'BAT' | 'BOWL';
  ballLog: BallLogEntry[];
  score: number;
  target: number | null;
  wicketsLeft: number;
}): HandNumber {
  const { difficulty, aiRole, ballLog, score, target, wicketsLeft } = params;

  if (difficulty === 'casual') {
    // Casual AI actively includes 0 since 0 scores the bowler's number
    if (aiRole === 'BAT') {
      return pickWeighted({ 0: 1.0, 1: 1.1, 2: 1.25, 3: 1.2, 4: 1.35, 5: 1.0, 6: 1.1 });
    }
    return pickWeighted({ 0: 0.95, 1: 1.15, 2: 1.2, 3: 1.2, 4: 1.25, 5: 1.05, 6: 1.1 });
  }

  // Pro AI: pattern-adaptive frequency + recency + 0-steal awareness
  const humanPicksWhenBatting = ballLog
    .filter((b) => b.batterSide === 'host')
    .map((b) => b.batterPick);
  const humanPicksWhenBowling = ballLog
    .filter((b) => b.batterSide === 'guest')
    .map((b) => b.bowlerPick);

  if (aiRole === 'BOWL') {
    // AI wants to MATCH the human batter's pick (including catching 0 vs 0!)
    // and avoid feeding high runs if human spams 0
    const weights: Record<HandNumber, number> = {
      0: 0.95,
      1: 1.05,
      2: 1.15,
      3: 1.15,
      4: 1.3,
      5: 1.05,
      6: 1.35,
    };

    humanPicksWhenBatting.forEach((pick, idx) => {
      const recency = 0.6 + (idx / Math.max(1, humanPicksWhenBatting.length)) * 1.4;
      weights[pick] += recency * 0.9;
    });

    if (humanPicksWhenBatting.length >= 2) {
      const last = humanPicksWhenBatting[humanPicksWhenBatting.length - 1];
      for (let i = 0; i < humanPicksWhenBatting.length - 1; i++) {
        if (humanPicksWhenBatting[i] === last) {
          const nextPick = humanPicksWhenBatting[i + 1];
          weights[nextPick] += 1.25;
        }
      }
      if (last === 0 || last === 6 || last === 4) {
        weights[last] += 0.65;
      }
    }

    // If human has been picking 0 frequently to steal runs, bowl 0 or 1/2 to limit damage
    const recentZeroCount = humanPicksWhenBatting.slice(-4).filter((p) => p === 0).length;
    if (recentZeroCount >= 2) {
      weights[0] += 1.4;
      weights[1] += 0.7;
      weights[6] *= 0.55;
    }

    if (target !== null) {
      const needed = target - score;
      if (needed >= 1 && needed <= 6) {
        weights[needed as HandNumber] += 1.5;
        weights[0] += 0.5;
      }
    }

    if (wicketsLeft === 1) {
      weights[0] += 0.45;
      weights[1] += 0.45;
    }

    return pickWeighted(weights);
  }

  // AI is BATTING:
  // Since Batter 0 scores the Bowler's number, AI uses 0 strategically when human bowls big numbers!
  const avoidScores: Record<HandNumber, number> = {
    0: 0,
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
    6: 0,
  };

  let humanBowlSum = 0;
  humanPicksWhenBowling.forEach((pick, idx) => {
    const recency = 0.6 + (idx / Math.max(1, humanPicksWhenBowling.length)) * 1.3;
    avoidScores[pick] += recency;
    humanBowlSum += pick;
  });

  if (humanPicksWhenBowling.length >= 1) {
    const lastBowled = humanPicksWhenBowling[humanPicksWhenBowling.length - 1];
    avoidScores[lastBowled] += 0.85;
  }

  const avgHumanBowl =
    humanPicksWhenBowling.length > 0 ? humanBowlSum / humanPicksWhenBowling.length : 3.2;

  // Higher 0 weight when human tends to bowl 4, 5, or 6
  const zeroStrategicWeight = avgHumanBowl >= 3.5 ? 1.65 : 1.05;

  const batWeights: Record<HandNumber, number> = {
    0: zeroStrategicWeight,
    1: 0.85,
    2: 1.15,
    3: 1.35,
    4: 1.75,
    5: 1.65,
    6: 1.95,
  };

  for (const n of ALL_NUMS) {
    batWeights[n] = Math.max(0.2, batWeights[n] / (1 + avoidScores[n] * 0.48));
  }

  if (target !== null) {
    const needed = target - score;
    if (needed <= 6 && needed >= 1) {
      for (const n of ALL_NUMS) {
        if (n >= needed) {
          batWeights[n] *= 1.3;
        }
      }
    }
  }

  return pickWeighted(batWeights);
}
