import React, { useEffect, useRef, useState } from 'react';
import {
  StadiumAnimStage,
  StadiumBallEvent,
  StadiumMatchState,
} from '../types/stadiumTest';
import { stadiumSound } from '../utils/stadiumSound';

interface StadiumCanvasProps {
  match: StadiumMatchState;
  animStage: StadiumAnimStage;
  onAnimationComplete: (seq: number) => void;
  onBowlImpact?: (event: StadiumBallEvent) => void;
}

interface Point2D {
  x: number;
  y: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

const RUNUP_DURATION_MS = 340;
const OUTCOME_DURATION_MS = 920;

// 7 normalized polar fielder angles around the oval (rad, 0 = right, PI/2 = bottom)
const FIELDER_ANGLES = [
  -2.62, // Deep square / fine leg
  -2.02, // Deep midwicket
  -1.12, // Long-on / mid-on
  -0.46, // Cover / extra cover
  0.28, // Point / backward point
  2.42, // Deep fine leg / third man
  1.15, // Slip / short fine
];

const FIELDER_RADII = [0.68, 0.72, 0.74, 0.64, 0.62, 0.74, 0.56];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export const StadiumCanvas: React.FC<StadiumCanvasProps> = ({
  match,
  animStage,
  onAnimationComplete,
  onBowlImpact,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [flashBadge, setFlashBadge] = useState<{
    text: string;
    tone: 'cyan' | 'purple' | 'rose' | 'amber' | 'slate';
  } | null>(null);

  const callbacksRef = useRef({ onAnimationComplete, onBowlImpact });
  callbacksRef.current = { onAnimationComplete, onBowlImpact };

  const activeAnimRef = useRef<{
    seq: number;
    event: StadiumBallEvent;
    startTime: number;
    impactFired: boolean;
    outcomeSoundFired: boolean;
    sparksSpawned: boolean;
    sparks: SparkParticle[];
    finished: boolean;
  } | null>(null);

  const matchRef = useRef(match);
  matchRef.current = match;
  const animStageRef = useRef(animStage);
  animStageRef.current = animStage;
  const triggerRenderRef = useRef<() => void>(() => {});
  const rafIdRef = useRef<number>(0);
  const timeoutIdsRef = useRef<Set<number>>(new Set());
  const lastPlayedSeqRef = useRef<number>(
    animStage === 'IDLE' && match.lastBallEvent ? match.lastBallEvent.seq : 0
  );

  // Trigger animation timeline whenever a strictly newer ball event starts
  useEffect(() => {
    const ev = match.lastBallEvent;

    // Reset sequence tracker only on a brand new match
    if (
      ev === null &&
      animStage === 'IDLE' &&
      match.ballsInInnings === 0 &&
      match.score === 0 &&
      match.wickets === 0 &&
      match.innings === 1 &&
      !match.isSuperOver
    ) {
      lastPlayedSeqRef.current = 0;
    }

    if (!ev || animStage === 'IDLE') {
      activeAnimRef.current = null;
      setFlashBadge(null);
      triggerRenderRef.current();
      return () => {
        timeoutIdsRef.current.forEach((id) => window.clearTimeout(id));
        timeoutIdsRef.current.clear();
      };
    }

    if (activeAnimRef.current?.seq === ev.seq && !activeAnimRef.current.finished) {
      return () => {
        timeoutIdsRef.current.forEach((id) => window.clearTimeout(id));
        timeoutIdsRef.current.clear();
      };
    }

    if (ev.seq <= lastPlayedSeqRef.current) {
      return () => {
        timeoutIdsRef.current.forEach((id) => window.clearTimeout(id));
        timeoutIdsRef.current.clear();
      };
    }

    lastPlayedSeqRef.current = ev.seq;
    activeAnimRef.current = {
      seq: ev.seq,
      event: ev,
      startTime: performance.now(),
      impactFired: false,
      outcomeSoundFired: false,
      sparksSpawned: false,
      sparks: [],
      finished: false,
    };
    stadiumSound.playBowlRelease();
    triggerRenderRef.current();

    return () => {
      timeoutIdsRef.current.forEach((id) => window.clearTimeout(id));
      timeoutIdsRef.current.clear();
    };
  }, [
    match.lastBallEvent,
    animStage,
    match.ballsInInnings,
    match.score,
    match.wickets,
    match.innings,
    match.isSuperOver,
  ]);

  const skipActiveAnimation = () => {
    const anim = activeAnimRef.current;
    if (!anim || anim.finished) return;
    anim.finished = true;
    activeAnimRef.current = null;
    if (!anim.impactFired) {
      anim.impactFired = true;
      callbacksRef.current.onBowlImpact?.(anim.event);
    }
    setFlashBadge(null);
    callbacksRef.current.onAnimationComplete(anim.seq);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 360;
    let height = 220;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const scheduleFrame = () => {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = requestAnimationFrame(render);
    };

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(260, Math.floor(rect.width));
      height = Math.max(170, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      scheduleFrame();
    };

    const drawStumps = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      flashingRed: boolean,
      scatterProgress: number
    ) => {
      const offsets = [-5.5, 0, 5.5];
      offsets.forEach((dx, idx) => {
        ctx.save();
        const tilt =
          scatterProgress > 0
            ? (idx - 1) * 0.48 * easeOutCubic(scatterProgress)
            : 0;
        const shiftX =
          scatterProgress > 0
            ? (idx - 1) * 7 * easeOutCubic(scatterProgress)
            : 0;
        const shiftY =
          scatterProgress > 0
            ? (idx === 1 ? -4 : 3) * easeOutCubic(scatterProgress)
            : 0;

        ctx.translate(x + dx + shiftX, y + shiftY);
        ctx.rotate(tilt);
        ctx.fillStyle = flashingRed ? '#fb7185' : '#fef3c7';
        ctx.shadowColor = flashingRed
          ? 'rgba(244,63,94,0.95)'
          : 'rgba(251,191,36,0.5)';
        ctx.shadowBlur = flashingRed ? 10 : 4;
        ctx.fillRect(-1.3, -6, 2.6, 10);
        ctx.restore();
      });

      // Bails (fly apart when scatterProgress > 0)
      if (scatterProgress > 0) {
        const p = easeOutCubic(scatterProgress);
        const leftBailX = x - 3 - p * 22;
        const leftBailY = y - 6 - Math.sin(p * Math.PI) * 18 + p * 12;
        const rightBailX = x + 3 + p * 24;
        const rightBailY = y - 6 - Math.sin(p * Math.PI) * 22 + p * 9;

        [
          { bx: leftBailX, by: leftBailY, rot: -p * 7.5 },
          { bx: rightBailX, by: rightBailY, rot: p * 8.2 },
        ].forEach((b) => {
          ctx.save();
          ctx.translate(b.bx, b.by);
          ctx.rotate(b.rot);
          ctx.fillStyle = '#fde68a';
          ctx.shadowColor = 'rgba(244,63,94,0.9)';
          ctx.shadowBlur = 8;
          ctx.fillRect(-4, -1.3, 8, 2.6);
          ctx.restore();
        });
      } else {
        ctx.fillStyle = '#fbbf24';
        ctx.fillRect(x - 5.5, y - 6.5, 5, 2);
        ctx.fillRect(x + 0.5, y - 6.5, 5, 2);
      }
    };

    const drawPlayerMarker = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      fill: string,
      ring: string,
      label: string,
      options?: {
        hasBat?: boolean;
        batSwing?: number;
        isStriker?: boolean;
        isBowler?: boolean;
        showLabel?: boolean;
      }
    ) => {
      const r = options?.isStriker ? 8.5 : options?.isBowler ? 7.8 : 6.4;

      // Ground shadow
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.65, r * 0.9, r * 0.45, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(2,6,23,0.55)';
      ctx.fill();

      // Bat beside striker
      if (options?.hasBat) {
        ctx.save();
        ctx.translate(x + r * 0.85, y - 1);
        ctx.rotate(-0.45 + (options.batSwing ?? 0));
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 1;
        ctx.fillRect(-1.8, -11, 3.6, 11);
        ctx.strokeRect(-1.8, -11, 3.6, 11);
        ctx.restore();
      }

      // Outer neon ring
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = options?.isStriker ? 2.2 : 1.7;
      ctx.strokeStyle = ring;
      ctx.shadowColor = ring;
      ctx.shadowBlur = options?.isStriker ? 12 : 6;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Inner visor dot
      ctx.beginPath();
      ctx.arc(x, y, r * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fill();

      // Crisp name tag
      if (options?.showLabel !== false && label) {
        ctx.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const tagY = options?.isBowler ? y - r - 10 : y + r + 10;
        const textW = ctx.measureText(label).width;
        const padX = 5;
        ctx.fillStyle = 'rgba(7,11,20,0.82)';
        ctx.beginPath();
        ctx.roundRect(x - textW / 2 - padX, tagY - 7, textW + padX * 2, 14, 5);
        ctx.fill();
        ctx.strokeStyle = ring;
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(label, x, tagY + 0.5);
      }
    };

    const render = (now: number) => {
      const m = matchRef.current;
      const anim = activeAnimRef.current;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Compute timeline progress
      let stage: 'IDLE' | 'RUNUP' | 'OUTCOME' = 'IDLE';
      let runupP = 0;
      let outcomeP = 0;

      if (anim && !anim.finished && animStageRef.current !== 'IDLE') {
        const elapsed = now - anim.startTime;
        if (elapsed < RUNUP_DURATION_MS) {
          stage = 'RUNUP';
          runupP = clamp(elapsed / RUNUP_DURATION_MS, 0, 1);
        } else if (elapsed < RUNUP_DURATION_MS + OUTCOME_DURATION_MS) {
          stage = 'OUTCOME';
          outcomeP = clamp(
            (elapsed - RUNUP_DURATION_MS) / OUTCOME_DURATION_MS,
            0,
            1
          );

          if (!anim.impactFired) {
            anim.impactFired = true;
            callbacksRef.current.onBowlImpact?.(anim.event);
          }
          if (!anim.outcomeSoundFired) {
            anim.outcomeSoundFired = true;
            const ev = anim.event;
            if (ev.isWicket) {
              stadiumSound.playWicket();
              setFlashBadge({ text: 'WICKET!', tone: 'rose' });
            } else if (ev.runs === 6) {
              stadiumSound.playRunOutcome(6);
              setFlashBadge({
                text: ev.isZeroSteal ? 'SIX! (0 STEAL)' : 'MAXIMUM SIX!',
                tone: 'purple',
              });
            } else if (ev.runs === 4) {
              stadiumSound.playRunOutcome(4);
              setFlashBadge({
                text: ev.isZeroSteal ? 'FOUR! (0 STEAL)' : 'CRACKING FOUR!',
                tone: 'cyan',
              });
            } else if (ev.runs === 5) {
              stadiumSound.playRunOutcome(5);
              setFlashBadge({ text: 'RARE 5 · OVERTHROW!', tone: 'amber' });
            } else if (ev.runs === 0) {
              stadiumSound.playRunOutcome(0);
              setFlashBadge({ text: 'DOT BALL', tone: 'slate' });
            } else {
              stadiumSound.playRunOutcome(ev.runs);
              setFlashBadge({
                text: `+${ev.runs} ${ev.runs === 1 ? 'RUN' : 'RUNS'}${
                  ev.isZeroSteal ? ' (0 STEAL)' : ''
                }`,
                tone: 'cyan',
              });
            }
          }
        } else {
          anim.finished = true;
          setFlashBadge(null);
          callbacksRef.current.onAnimationComplete(anim.seq);
        }
      }

      // Micro screen shake on WICKET impact
      let shakeX = 0;
      let shakeY = 0;
      if (stage === 'OUTCOME' && anim?.event.isWicket && outcomeP < 0.45) {
        const intensity = (1 - outcomeP / 0.45) * 5.5;
        shakeX = Math.sin(now * 0.09) * intensity;
        shakeY = Math.cos(now * 0.11) * intensity * 0.7;
      }

      ctx.translate(shakeX, shakeY);

      const cx = width / 2;
      const cy = height / 2;
      const rx = width * 0.46;
      const ry = height * 0.43;

      // 1. Stadium Outer Concrete Bowl & Floodlights
      const bgGrad = ctx.createRadialGradient(cx, cy, ry * 0.25, cx, cy, Math.max(rx, ry) * 1.35);
      bgGrad.addColorStop(0, '#091522');
      bgGrad.addColorStop(1, '#04070e');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(-16, -16, width + 32, height + 32);

      // Corner neon floodlight halos (cyan & purple stadium atmosphere)
      [
        { x: width * 0.08, y: height * 0.1, c: 'rgba(34,211,238,0.14)' },
        { x: width * 0.92, y: height * 0.1, c: 'rgba(168,85,247,0.14)' },
        { x: width * 0.08, y: height * 0.9, c: 'rgba(168,85,247,0.12)' },
        { x: width * 0.92, y: height * 0.9, c: 'rgba(34,211,238,0.12)' },
      ].forEach((fl) => {
        const g = ctx.createRadialGradient(fl.x, fl.y, 2, fl.x, fl.y, width * 0.28);
        g.addColorStop(0, fl.c);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      });

      // 2. Deep Emerald / Dark Green Oval Outfield with Concentric Mowing Rings
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.clip();

      const turfGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, rx);
      turfGrad.addColorStop(0, '#0b5c43');
      turfGrad.addColorStop(0.55, '#074534');
      turfGrad.addColorStop(1, '#042a20');
      ctx.fillStyle = turfGrad;
      ctx.fillRect(cx - rx, cy - ry, rx * 2, ry * 2);

      // Concentric mowed rings
      [0.86, 0.72, 0.58, 0.44].forEach((ratio, idx) => {
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * ratio, ry * ratio, 0, 0, Math.PI * 2);
        ctx.fillStyle =
          idx % 2 === 0 ? 'rgba(16,185,129,0.065)' : 'rgba(2,24,18,0.08)';
        ctx.fill();
      });

      // Vertical mower stripes
      const stripeW = Math.max(14, Math.floor(width / 18));
      for (let sx = cx - rx; sx < cx + rx; sx += stripeW * 2) {
        ctx.fillStyle = 'rgba(255,255,255,0.024)';
        ctx.fillRect(sx, cy - ry, stripeW, ry * 2);
      }

      // 30-yard Inner Fielding Circle
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 0.54, ry * 0.56, 0, 0, Math.PI * 2);
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = 'rgba(165,243,252,0.34)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);

      // 3. 22-Yard Tan Pitch Strip & Crease Lines
      const pitchW = clamp(width * 0.082, 26, 38);
      const pitchH = ry * 0.92;
      const topCreaseY = cy - pitchH * 0.36;
      const botCreaseY = cy + pitchH * 0.36;
      const topStumpY = cy - pitchH * 0.43;
      const botStumpY = cy + pitchH * 0.43;

      const pitchGrad = ctx.createLinearGradient(cx, cy - pitchH / 2, cx, cy + pitchH / 2);
      pitchGrad.addColorStop(0, '#c7a474');
      pitchGrad.addColorStop(0.5, '#d8b98b');
      pitchGrad.addColorStop(1, '#c39f6e');
      ctx.fillStyle = pitchGrad;
      ctx.beginPath();
      ctx.roundRect(cx - pitchW / 2, cy - pitchH / 2, pitchW, pitchH, 4);
      ctx.fill();

      // Subtle worn bowler landing & batting crease patches
      ctx.fillStyle = 'rgba(120,83,44,0.22)';
      ctx.beginPath();
      ctx.ellipse(cx, topCreaseY + 12, pitchW * 0.24, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx, botCreaseY - 8, pitchW * 0.28, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crease lines (popping & bowling creases)
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 1.3;
      // Top popping & bowling
      ctx.beginPath();
      ctx.moveTo(cx - pitchW * 0.72, topCreaseY);
      ctx.lineTo(cx + pitchW * 0.72, topCreaseY);
      ctx.moveTo(cx - pitchW * 0.52, topStumpY);
      ctx.lineTo(cx + pitchW * 0.52, topStumpY);
      // Bottom popping & bowling
      ctx.moveTo(cx - pitchW * 0.72, botCreaseY);
      ctx.lineTo(cx + pitchW * 0.72, botCreaseY);
      ctx.moveTo(cx - pitchW * 0.52, botStumpY);
      ctx.lineTo(cx + pitchW * 0.52, botStumpY);
      ctx.stroke();

      ctx.restore(); // End oval clip

      // 4. Glowing Cyan / Gold Boundary Rope (+ Pulse Ring on FOUR or SIX)
      const isBoundaryPulse =
        stage === 'OUTCOME' &&
        anim &&
        !anim.event.isWicket &&
        (anim.event.runs === 4 || anim.event.runs === 6);

      if (isBoundaryPulse && anim) {
        const pulse = Math.sin(outcomeP * Math.PI * 4) * 0.5 + 0.5;
        ctx.beginPath();
        ctx.ellipse(
          cx,
          cy,
          rx + 3 + pulse * 5,
          ry + 3 + pulse * 4,
          0,
          0,
          Math.PI * 2
        );
        ctx.strokeStyle =
          anim.event.runs === 6
            ? `rgba(168,85,247,${0.55 - outcomeP * 0.35})`
            : `rgba(34,211,238,${0.65 - outcomeP * 0.4})`;
        ctx.lineWidth = 5;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.strokeStyle = isBoundaryPulse
        ? anim?.event.runs === 6
          ? '#c084fc'
          : '#22d3ee'
        : 'rgba(34,211,238,0.68)';
      ctx.lineWidth = isBoundaryPulse ? 3.2 : 2.2;
      ctx.shadowColor =
        anim?.event.runs === 6 && isBoundaryPulse
          ? 'rgba(168,85,247,0.95)'
          : 'rgba(34,211,238,0.85)';
      ctx.shadowBlur = isBoundaryPulse ? 16 : 8;
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Dashed gold boundary cushions inside rope
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx - 1.5, ry - 1.5, 0, 0, Math.PI * 2);
      ctx.setLineDash([8, 12]);
      ctx.strokeStyle = 'rgba(251,191,36,0.75)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.setLineDash([]);

      // 5. Stumps at Top & Bottom
      const wicketFlashRed =
        stage === 'OUTCOME' && Boolean(anim?.event.isWicket) && outcomeP > 0.04;
      const bailScatter =
        stage === 'OUTCOME' && Boolean(anim?.event.isWicket)
          ? clamp((outcomeP - 0.05) / 0.55, 0, 1)
          : 0;

      drawStumps(ctx, cx, topStumpY, false, 0);
      drawStumps(ctx, cx, botStumpY, wicketFlashRed, bailScatter);

      // 6. Compute Active Fielder Positions & Ball Trajectory
      const fielderPoints: Point2D[] = FIELDER_ANGLES.map((ang, i) => ({
        x: cx + Math.cos(ang) * rx * FIELDER_RADII[i],
        y: cy + Math.sin(ang) * ry * FIELDER_RADII[i],
      }));

      // Identify nearest fielder to shot if shot goes into outfield
      let chaserIdx = -1;
      let shotTargetX = cx;
      let shotTargetY = botCreaseY;
      if (anim && !anim.event.isWicket && anim.event.runs > 0) {
        const ang = anim.event.shotAngleRad;
        const distFactor =
          anim.event.runs === 6
            ? 1.16
            : anim.event.runs === 4
              ? 0.99
              : anim.event.runs === 5
                ? 1.02
                : anim.event.runs === 3
                  ? 0.84
                  : anim.event.runs === 2
                    ? 0.74
                    : 0.62;
        shotTargetX = cx + Math.cos(ang) * rx * distFactor;
        shotTargetY = cy + Math.sin(ang) * ry * distFactor;

        let bestD = Infinity;
        fielderPoints.forEach((fp, i) => {
          const d = Math.hypot(fp.x - shotTargetX, fp.y - shotTargetY);
          if (d < bestD) {
            bestD = d;
            chaserIdx = i;
          }
        });
      }

      // Draw 7 fielders (nearest fielder chases on 1/2/3/4/5)
      fielderPoints.forEach((fp, idx) => {
        let fx = fp.x;
        let fy = fp.y;
        if (
          stage === 'OUTCOME' &&
          anim &&
          idx === chaserIdx &&
          !anim.event.isWicket &&
          anim.event.runs >= 1 &&
          anim.event.runs <= 5
        ) {
          if (anim.event.runs === 5) {
            // Diving miss on rare 5
            const diveP = clamp(outcomeP / 0.55, 0, 1);
            const midX = lerp(cx, shotTargetX, 0.52);
            const midY = lerp(botCreaseY, shotTargetY, 0.52);
            fx = lerp(fp.x, midX, easeOutCubic(diveP));
            fy = lerp(fp.y, midY, easeOutCubic(diveP));
          } else {
            const chaseP = clamp(outcomeP / 0.62, 0, 1);
            const stopRatio = anim.event.runs === 4 ? 0.86 : 0.95;
            fx = lerp(fp.x, shotTargetX, easeInOutQuad(chaseP) * stopRatio);
            fy = lerp(fp.y, shotTargetY, easeInOutQuad(chaseP) * stopRatio);
          }
        }
        drawPlayerMarker(ctx, fx, fy, '#4c1d95', '#c084fc', '', {
          showLabel: false,
        });
      });

      // Wicketkeeper behind bottom stumps
      drawPlayerMarker(ctx, cx + 2, botStumpY + 18, '#581c87', '#f59e0b', 'WK', {
        showLabel: true,
      });

      // 7. Batter Markers (Physical Crossing on 1, 2, 3, 5)
      const currentStriker =
        m.players.find((p) => p.id === m.strikerId) ?? m.players[0];
      const currentNonStriker =
        m.players.find((p) => p.id === m.nonStrikerId) ?? m.players[1];
      const currentBowler =
        m.players.find((p) => p.id === m.activeBowlerId) ?? m.players[2];

      const strikerLabel =
        stage !== 'IDLE' && anim
          ? anim.event.preStrikerName
          : currentStriker.shortLabel;
      const nonStrikerLabel =
        stage !== 'IDLE' && anim
          ? anim.event.preNonStrikerName
          : currentNonStriker.shortLabel;
      const bowlerLabel =
        stage !== 'IDLE' && anim
          ? anim.event.preBowlerName
          : currentBowler.shortLabel;

      const laneOffset = pitchW * 0.68;
      let strikerX = cx - 4;
      let strikerY = botCreaseY - 1;
      let nonStrikerX = cx + laneOffset;
      let nonStrikerY = topCreaseY + 2;
      let batSwing = 0;

      if (stage === 'OUTCOME' && anim && !anim.event.isWicket) {
        // Quick bat swing arc at impact
        if (anim.event.runs > 0 && outcomeP < 0.28) {
          batSwing = Math.sin((outcomeP / 0.28) * Math.PI) * 1.4;
        }

        // Physical running between creases for 1, 2, 3, 5
        const crossings = anim.event.runCrossings;
        if (crossings > 0) {
          const runP = clamp((outcomeP - 0.08) / 0.84, 0, 1);
          const totalLeg = runP * crossings;
          const legIndex = Math.min(crossings - 1, Math.floor(totalLeg));
          const legFrac = easeInOutQuad(totalLeg - legIndex);
          const forward = legIndex % 2 === 0;

          const sStartY = forward ? botCreaseY : topCreaseY;
          const sEndY = forward ? topCreaseY : botCreaseY;
          const nStartY = forward ? topCreaseY : botCreaseY;
          const nEndY = forward ? botCreaseY : topCreaseY;

          strikerX = cx - laneOffset * 0.72;
          nonStrikerX = cx + laneOffset * 0.72;
          strikerY = lerp(sStartY, sEndY, legFrac);
          nonStrikerY = lerp(nStartY, nEndY, legFrac);
        }
      }

      drawPlayerMarker(
        ctx,
        nonStrikerX,
        nonStrikerY,
        '#0e7490',
        '#38bdf8',
        nonStrikerLabel,
        { showLabel: true }
      );
      drawPlayerMarker(
        ctx,
        strikerX,
        strikerY,
        '#0891b2',
        '#22d3ee',
        `${strikerLabel} *`,
        { hasBat: true, batSwing, isStriker: true, showLabel: true }
      );

      // 8. Bowler Run-Up Marker
      const bowlerStartY = topStumpY - 22;
      const bowlerReleaseY = topCreaseY - 4;
      let bowlerY = bowlerStartY;
      if (stage === 'RUNUP') {
        const moveP = clamp(runupP / 0.55, 0, 1);
        bowlerY = lerp(bowlerStartY, bowlerReleaseY, easeInOutQuad(moveP));
      } else if (stage === 'OUTCOME') {
        bowlerY = lerp(bowlerReleaseY, topCreaseY + 6, clamp(outcomeP / 0.4, 0, 1));
      }
      drawPlayerMarker(
        ctx,
        cx - 6,
        bowlerY,
        '#7e22ce',
        '#e879f9',
        bowlerLabel,
        { isBowler: true, showLabel: true }
      );

      // 9. Cricket Ball Physics, Trails, Dust Puffs & Fireworks
      if (stage === 'RUNUP' && runupP >= 0.48) {
        const deliveryP = clamp((runupP - 0.48) / 0.52, 0, 1);
        const bx = lerp(cx - 2, cx, deliveryP);
        const by = lerp(topCreaseY, botCreaseY - 3, deliveryP);
        const bounceArc = Math.sin(clamp((deliveryP - 0.62) / 0.38, 0, 1) * Math.PI) * 3.5;

        // Delivery streak
        ctx.beginPath();
        ctx.moveTo(cx - 2, lerp(topCreaseY, by, 0.5));
        ctx.lineTo(bx, by - bounceArc);
        ctx.strokeStyle = 'rgba(224,242,254,0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Ball shadow & sphere
        ctx.beginPath();
        ctx.arc(bx, by + 2, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fill();

        ctx.beginPath();
        ctx.arc(bx, by - bounceArc, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = '#f8fafc';
        ctx.shadowColor = '#22d3ee';
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
      }

      if (stage === 'OUTCOME' && anim) {
        const ev = anim.event;

        if (ev.isWicket) {
          // Ball smashes through stumps into keeper
          const hitP = clamp(outcomeP / 0.28, 0, 1);
          const bx = lerp(cx, cx + 6, hitP);
          const by = lerp(botCreaseY - 4, botStumpY + 12, hitP);
          ctx.beginPath();
          ctx.arc(bx, by, 3.8, 0, Math.PI * 2);
          ctx.fillStyle = '#fb7185';
          ctx.shadowColor = 'rgba(244,63,94,0.95)';
          ctx.shadowBlur = 12;
          ctx.fill();
          ctx.shadowBlur = 0;
        } else if (ev.runs === 0) {
          // 0 (Dot Ball): stops at keeper with a soft dust puff
          const dotP = clamp(outcomeP / 0.35, 0, 1);
          const bx = cx;
          const by = lerp(botCreaseY, botStumpY + 16, easeOutCubic(dotP));

          // Dust puff around pitch & keeper
          const puffR = 4 + easeOutCubic(outcomeP) * 14;
          ctx.beginPath();
          ctx.arc(cx, botStumpY + 14, puffR, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(226,232,240,${(1 - outcomeP) * 0.55})`;
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(bx, by, 3.6, 0, Math.PI * 2);
          ctx.fillStyle = '#e2e8f0';
          ctx.fill();
        } else if (ev.runs === 6) {
          // 6 (SIX!): High-arcing parabolic lofted shot with growing ground shadow + fireworks
          const flightP = clamp(outcomeP / 0.72, 0, 1);
          const groundX = lerp(cx, shotTargetX, flightP);
          const groundY = lerp(botCreaseY, shotTargetY, flightP);
          const arcHeight = Math.sin(flightP * Math.PI) * (ry * 0.42);
          const ballX = groundX;
          const ballY = groundY - arcHeight;
          const ballScale = 1 + Math.sin(flightP * Math.PI) * 1.15;

          // Parabolic shadow on grass
          ctx.beginPath();
          ctx.ellipse(
            groundX,
            groundY,
            4.5 + Math.sin(flightP * Math.PI) * 4,
            2.6 + Math.sin(flightP * Math.PI) * 2.2,
            0,
            0,
            Math.PI * 2
          );
          ctx.fillStyle = 'rgba(2,6,23,0.45)';
          ctx.fill();

          // Lofted flight ribbon
          ctx.beginPath();
          ctx.moveTo(cx, botCreaseY);
          ctx.quadraticCurveTo(
            (cx + groundX) / 2,
            (botCreaseY + groundY) / 2 - ry * 0.45,
            ballX,
            ballY
          );
          ctx.strokeStyle = 'rgba(192,132,252,0.55)';
          ctx.lineWidth = 2.4;
          ctx.stroke();

          // Ball scaling in sky
          ctx.beginPath();
          ctx.arc(ballX, ballY, 3.8 * ballScale, 0, Math.PI * 2);
          ctx.fillStyle = '#fef08a';
          ctx.shadowColor = '#c084fc';
          ctx.shadowBlur = 14;
          ctx.fill();
          ctx.shadowBlur = 0;

          // Fireworks burst as it clears boundary rope
          if (flightP >= 0.68 && !anim.sparksSpawned) {
            anim.sparksSpawned = true;
            const colors = ['#22d3ee', '#c084fc', '#fbbf24', '#f472b6'];
            for (let i = 0; i < 24; i++) {
              const a = (i / 24) * Math.PI * 2 + Math.random() * 0.25;
              const spd = 1.4 + Math.random() * 2.6;
              anim.sparks.push({
                x: shotTargetX,
                y: shotTargetY,
                vx: Math.cos(a) * spd,
                vy: Math.sin(a) * spd,
                color: colors[i % colors.length],
                size: 2.2 + Math.random() * 2,
                life: 0,
                maxLife: 24 + Math.random() * 14,
              });
            }
          }
        } else if (ev.runs === 4 || ev.runs === 5) {
          // 4 (FOUR!) or 5 (Rare 5 overthrow trail)
          const travelP = clamp(outcomeP / 0.64, 0, 1);
          const bx = lerp(cx, shotTargetX, easeOutCubic(travelP));
          const by = lerp(botCreaseY, shotTargetY, easeOutCubic(travelP));

          // Grounded tracer trail
          const trailGrad = ctx.createLinearGradient(cx, botCreaseY, bx, by);
          trailGrad.addColorStop(0, 'rgba(34,211,238,0)');
          trailGrad.addColorStop(
            1,
            ev.runs === 5 ? 'rgba(245,158,11,0.9)' : 'rgba(34,211,238,0.92)'
          );
          ctx.beginPath();
          ctx.moveTo(cx, botCreaseY);
          ctx.lineTo(bx, by);
          ctx.strokeStyle = trailGrad;
          ctx.lineWidth = ev.runs === 5 ? 3.2 : 2.8;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(bx, by, 4, 0, Math.PI * 2);
          ctx.fillStyle = ev.runs === 5 ? '#fbbf24' : '#67e8f9';
          ctx.shadowColor = ev.runs === 5 ? '#f59e0b' : '#22d3ee';
          ctx.shadowBlur = 12;
          ctx.fill();
          ctx.shadowBlur = 0;

          if (travelP >= 0.86 && !anim.sparksSpawned) {
            anim.sparksSpawned = true;
            for (let i = 0; i < 12; i++) {
              const a = Math.random() * Math.PI * 2;
              anim.sparks.push({
                x: shotTargetX,
                y: shotTargetY,
                vx: Math.cos(a) * (1 + Math.random() * 1.8),
                vy: Math.sin(a) * (1 + Math.random() * 1.8),
                color: ev.runs === 5 ? '#fbbf24' : '#22d3ee',
                size: 2,
                life: 0,
                maxLife: 18,
              });
            }
          }
        } else {
          // 1, 2, 3 Quick Runs: shoots to gap -> fielder collects -> throws back
          let bx = cx;
          let by = botCreaseY;
          if (outcomeP < 0.56) {
            const outP = easeOutCubic(outcomeP / 0.56);
            bx = lerp(cx, shotTargetX, outP);
            by = lerp(botCreaseY, shotTargetY, outP);
          } else {
            const retP = easeInOutQuad((outcomeP - 0.56) / 0.44);
            bx = lerp(shotTargetX, cx, retP);
            by = lerp(shotTargetY, botStumpY, retP);
          }

          ctx.beginPath();
          ctx.moveTo(
            outcomeP < 0.56 ? lerp(cx, bx, 0.45) : shotTargetX,
            outcomeP < 0.56 ? lerp(botCreaseY, by, 0.45) : shotTargetY
          );
          ctx.lineTo(bx, by);
          ctx.strokeStyle = 'rgba(103,232,249,0.5)';
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(bx, by, 3.8, 0, Math.PI * 2);
          ctx.fillStyle = '#f8fafc';
          ctx.shadowColor = '#22d3ee';
          ctx.shadowBlur = 8;
          ctx.fill();
          ctx.shadowBlur = 0;
        }

        // Render active sparks/fireworks
        if (anim.sparks.length > 0) {
          anim.sparks.forEach((sp) => {
            sp.x += sp.vx;
            sp.y += sp.vy;
            sp.vx *= 0.94;
            sp.vy *= 0.94;
            sp.life += 1;
            const alpha = clamp(1 - sp.life / sp.maxLife, 0, 1);
            if (alpha > 0) {
              ctx.beginPath();
              ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
              ctx.fillStyle = sp.color;
              ctx.globalAlpha = alpha;
              ctx.fill();
              ctx.globalAlpha = 1;
            }
          });
        }
      }

      ctx.restore();

      if (anim && !anim.finished && animStageRef.current !== 'IDLE') {
        rafIdRef.current = requestAnimationFrame(render);
      }
    };

    triggerRenderRef.current = scheduleFrame;
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafIdRef.current);
      timeoutIdsRef.current.forEach((id) => window.clearTimeout(id));
      timeoutIdsRef.current.clear();
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!activeAnimRef.current || activeAnimRef.current.finished) {
      triggerRenderRef.current();
    }
  }, [match]);

  const badgeToneClass =
    flashBadge?.tone === 'rose'
      ? 'bg-rose-500/30 border-rose-400/80 text-rose-100 shadow-[0_0_24px_rgba(244,63,94,0.45)]'
      : flashBadge?.tone === 'purple'
        ? 'bg-purple-500/30 border-purple-400/80 text-purple-100 shadow-[0_0_24px_rgba(168,85,247,0.45)]'
        : flashBadge?.tone === 'amber'
          ? 'bg-amber-500/30 border-amber-400/80 text-amber-100 shadow-[0_0_24px_rgba(245,158,11,0.4)]'
          : flashBadge?.tone === 'slate'
            ? 'bg-slate-800/90 border-slate-400/50 text-slate-100'
            : 'bg-cyan-500/30 border-cyan-400/80 text-cyan-100 shadow-[0_0_24px_rgba(6,182,212,0.45)]';

  return (
    <div
      ref={containerRef}
      onClick={animStage !== 'IDLE' ? skipActiveAnimation : undefined}
      role={animStage !== 'IDLE' ? 'button' : undefined}
      tabIndex={animStage !== 'IDLE' ? 0 : undefined}
      onKeyDown={
        animStage !== 'IDLE'
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                skipActiveAnimation();
              }
            }
          : undefined
      }
      aria-label={
        animStage !== 'IDLE'
          ? 'Tap stadium to skip ball animation'
          : 'Live 2D Top-Down Cricket Stadium'
      }
      className={`relative w-full h-full min-h-[175px] rounded-2xl overflow-hidden border border-white/10 bg-[#050811] ${
        animStage !== 'IDLE' ? 'cursor-pointer' : ''
      }`}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />

      {/* Center Flash Callout (FOUR!, SIX!, WICKET!, etc.) */}
      {flashBadge && animStage === 'OUTCOME_ANIM' && (
        <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-10">
          <div
            className={`px-3.5 py-1 rounded-xl border font-display text-xs sm:text-sm font-extrabold tracking-wide whitespace-nowrap animate-hand-reveal ${badgeToneClass}`}
          >
            {flashBadge.text}
          </div>
        </div>
      )}

      {/* Tap-to-Skip Hint during Ball Animation */}
      {animStage !== 'IDLE' && (
        <div className="pointer-events-none absolute bottom-1.5 right-2.5 z-10 rounded-lg bg-slate-950/80 border border-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-300">
          Tap stadium to skip
        </div>
      )}
    </div>
  );
};
