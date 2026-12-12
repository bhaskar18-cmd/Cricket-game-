import React from 'react';
import { TeamId } from '../types/wallSniper';

interface SniperSilhouetteProps {
  team: TeamId;
  eliminated?: boolean;
  className?: string;
}

export const SniperSilhouetteIcon: React.FC<SniperSilhouetteProps> = ({
  team,
  eliminated = false,
  className = 'w-8 h-8',
}) => {
  const primary = eliminated
    ? '#F43F5E'
    : team === 'A'
      ? '#22D3EE'
      : '#C084FC';
  const secondary = eliminated
    ? '#881337'
    : team === 'A'
      ? '#0E7490'
      : '#6B21A8';

  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Tactical hood & shoulders */}
      <path
        d="M11 42C11 33.5 16.2 28.5 24 28.5C31.8 28.5 37 33.5 37 42"
        fill={secondary}
        fillOpacity="0.48"
        stroke={primary}
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Tactical collar armor */}
      <path
        d="M17 31.5L24 35L31 31.5"
        stroke={primary}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Helmet / stealth cowl */}
      <path
        d="M16 20C16 14.2 19.6 10 24 10C28.4 10 32 14.2 32 20V23.5C32 25.8 28.8 27.5 24 27.5C19.2 27.5 16 25.8 16 23.5V20Z"
        fill="#0F172A"
        stroke={primary}
        strokeWidth="2"
      />
      {/* Visor */}
      {eliminated ? (
        <>
          <path
            d="M19.5 18.5L22.5 21.5M22.5 18.5L19.5 21.5M25.5 18.5L28.5 21.5M28.5 18.5L25.5 21.5"
            stroke="#FDA4AF"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      ) : (
        <path
          d="M18.5 19.2H29.5L28.2 22.4H19.8L18.5 19.2Z"
          fill={primary}
          fillOpacity="0.92"
        />
      )}
      {/* Sniper barrel */}
      <path
        d="M31 33L42 25.5"
        stroke={primary}
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="42" cy="25.5" r="1.6" fill={primary} />
    </svg>
  );
};

interface CrackOverlayProps {
  variant: 'cleared' | 'hit' | 'eliminated';
}

export const BunkerCracksOverlay: React.FC<CrackOverlayProps> = ({ variant }) => {
  const strokeColor =
    variant === 'cleared'
      ? 'rgba(148, 163, 184, 0.55)'
      : variant === 'hit'
        ? 'rgba(251, 146, 60, 0.92)'
        : 'rgba(244, 63, 94, 0.85)';

  return (
    <svg
      viewBox="0 0 100 72"
      fill="none"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <circle
        cx="50"
        cy="36"
        r={variant === 'cleared' ? 4.5 : 6}
        fill="#020617"
        stroke={strokeColor}
        strokeWidth="1.8"
      />
      <path
        d="M50 36L24 14M50 36L16 39M50 36L28 60M50 36L74 12M50 36L84 41M50 36L71 62M50 36L49 8"
        stroke={strokeColor}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path
        d="M34 22L28 28M65 21L71 29M36 51L30 47M65 50L73 48"
        stroke={strokeColor}
        strokeWidth="1"
        strokeLinecap="round"
        opacity="0.7"
      />
    </svg>
  );
};

export const HeartMeter: React.FC<{ hp: number; maxHp: number; team: TeamId }> = ({
  hp,
  maxHp,
  team,
}) => {
  const activeColor = team === 'A' ? 'text-cyan-400' : 'text-purple-400';

  return (
    <div
      className="inline-flex items-center gap-0.5"
      aria-label={`${hp} of ${maxHp} HP`}
    >
      {Array.from({ length: maxHp }, (_, idx) => {
        const filled = idx < hp;
        return (
          <svg
            key={idx}
            viewBox="0 0 20 20"
            className={`h-3.5 w-3.5 transition-transform duration-150 ${
              filled ? `${activeColor} scale-100` : 'text-slate-600/60 scale-90'
            }`}
            fill={filled ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden="true"
          >
            <path d="M10 17.2s-6.2-3.9-7.6-7.6C1.4 7 2.8 4.2 5.7 4.2c1.7 0 3.2.9 4.3 2.4 1.1-1.5 2.6-2.4 4.3-2.4 2.9 0 4.3 2.8 3.3 5.4-1.4 3.7-7.6 7.6-7.6 7.6z" />
          </svg>
        );
      })}
    </div>
  );
};
