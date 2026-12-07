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
  // 'guest' is AI, 'host' is Human player
  if (difficulty === 'casual') {
    return Math.random() < 0.5 ? 'guest' : 'host';
  }
  // Pro AI slightly favors batting first to set pressure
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
    if (aiRole === 'BAT') {
      return pickWeighted({ 0: 0.7, 1: 1.1, 2: 1.3, 3: 1.2, 4: 1.4, 5: 1.0, 6: 1.1 });
    }
    return pickWeighted({ 0: 0.8, 1: 1.2, 2: 1.2, 3: 1.2, 4: 1.3, 5: 1.0, 6: 1.1 });
  }

  // Pro AI: pattern-adaptive frequency + recency + match situation engine
  const humanPicksWhenBatting = ballLog
    .filter((b) => b.batterSide === 'host')
    .map((b) => b.batterPick);
  const humanPicksWhenBowling = ballLog
    .filter((b) => b.batterSide === 'guest')
    .map((b) => b.bowlerPick);

  if (aiRole === 'BOWL') {
    // AI wants to MATCH the human batter's pick to take a wicket
    const weights: Record<HandNumber, number> = {
      0: 0.5,
      1: 1.0,
      2: 1.1,
      3: 1.1,
      4: 1.35,
      5: 1.05,
      6: 1.45,
    };

    // Analyze human's batting history with exponential recency decay
    humanPicksWhenBatting.forEach((pick, idx) => {
      const recency = 0.6 + (idx / Math.max(1, humanPicksWhenBatting.length)) * 1.4;
      weights[pick] += recency * 0.9;
    });

    // Bigram transition check: what did human pick after their last pick?
    if (humanPicksWhenBatting.length >= 2) {
      const last = humanPicksWhenBatting[humanPicksWhenBatting.length - 1];
      for (let i = 0; i < humanPicksWhenBatting.length - 1; i++) {
        if (humanPicksWhenBatting[i] === last) {
          const nextPick = humanPicksWhenBatting[i + 1];
          weights[nextPick] += 1.25;
        }
      }
      // Also account for repeat aversion or double-tap habits
      if (last === 6 || last === 4) {
        weights[last] += 0.65;
      }
    }

    // If human needs <= 6 runs to win, they often reach for the exact gap or 4/6
    if (target !== null) {
      const needed = target - score;
      if (needed >= 1 && needed <= 6) {
        weights[needed as HandNumber] += 1.6;
        weights[6] += 0.8;
      }
    }

    // If human has 1 wicket left, they sometimes play cautious 0/1/2
    if (wicketsLeft === 1) {
      weights[0] += 0.4;
      weights[1] += 0.5;
      weights[2] += 0.5;
    }

    return pickWeighted(weights);
  }

  // AI is BATTING: wants to AVOID matching the human bowler's pick while maximizing runs
  const avoidScores: Record<HandNumber, number> = {
    0: 0,
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
    6: 0,
  };

  humanPicksWhenBowling.forEach((pick, idx) => {
    const recency = 0.6 + (idx / Math.max(1, humanPicksWhenBowling.length)) * 1.3;
    avoidScores[pick] += recency;
  });

  if (humanPicksWhenBowling.length >= 1) {
    const lastBowled = humanPicksWhenBowling[humanPicksWhenBowling.length - 1];
    avoidScores[lastBowled] += 0.85;
  }

  const batWeights: Record<HandNumber, number> = {
    0: 0.35, // Only rarely dot when batting
    1: 0.9,
    2: 1.15,
    3: 1.35,
    4: 1.75,
    5: 1.65,
    6: 2.0,
  };

  // Penalize numbers the human frequently bowls
  for (const n of ALL_NUMS) {
    batWeights[n] = Math.max(0.2, batWeights[n] / (1 + avoidScores[n] * 0.48));
  }

  // Smart chase finishing
  if (target !== null) {
    const needed = target - score;
    if (needed <= 6 && needed >= 1) {
      // Slightly prefer winning safely with a number >= needed if available, or 1-3 if low
      for (const n of ALL_NUMS) {
        if (n >= needed) {
          batWeights[n] *= 1.35;
        }
      }
    }
  }

  return pickWeighted(batWeights);
}
