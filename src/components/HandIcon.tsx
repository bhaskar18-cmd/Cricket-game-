import React from 'react';
import { CoinSide, HandNumber } from '../types/game';

interface HandIconProps {
  value: HandNumber;
  className?: string;
  mirrored?: boolean;
}

/**
 * Custom crisp vector hand gestures for Hand Cricket 0–6:
 * 0 = Closed fist
 * 1–5 = Corresponding raised fingers
 * 6 = Thumbs up
 */
export const HandIcon: React.FC<HandIconProps> = ({ value, className = 'w-10 h-10', mirrored = false }) => {
  const transform = mirrored ? 'scale(-1, 1)' : undefined;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <g transform={transform} style={mirrored ? { transformOrigin: '32px 32px' } : undefined}>
        {value === 0 && (
          <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            {/* Closed fist */}
            <path
              d="M19 31V24C19 21.8 20.8 20 23 20C24.4 20 25.6 20.7 26.3 21.8C26.9 20.1 28.5 19 30.4 19C32.1 19 33.6 20 34.3 21.4C35 20.3 36.2 19.6 37.6 19.6C39.8 19.6 41.6 21.3 41.8 23.4C42.5 22.8 43.4 22.5 44.4 22.5C46.6 22.5 48.4 24.3 48.4 26.5V37.5C48.4 45.2 42.2 51.5 34.4 51.5H31C23.5 51.5 17.5 45.5 17.5 38V33.5C17.5 32.1 18.1 31.3 19 31Z"
              fill="currentColor"
              fillOpacity="0.16"
            />
            <path d="M26.5 21.5V30" />
            <path d="M34.3 21.5V30" />
            <path d="M41.8 23.2V30.5" />
            {/* Thumb tucked over curled fingers */}
            <path
              d="M18.5 32.5H31.5C33.7 32.5 35.5 34.3 35.5 36.5C35.5 38.7 33.7 40.5 31.5 40.5H23"
              fill="currentColor"
              fillOpacity="0.22"
            />
          </g>
        )}

        {value === 1 && (
          <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            {/* Index finger up */}
            <path
              d="M25.5 31V11.5C25.5 9.3 27.3 7.5 29.5 7.5C31.7 7.5 33.5 9.3 33.5 11.5V29"
              fill="currentColor"
              fillOpacity="0.18"
            />
            {/* Palm & curled fingers */}
            <path
              d="M25.5 29C22.4 29.3 19.5 31.5 19.5 35V40C19.5 47.4 25.5 53.5 33 53.5H35.5C42.7 53.5 48.5 47.7 48.5 40.5V31.5C48.5 29.3 46.7 27.5 44.5 27.5C43.1 27.5 41.8 28.2 41.1 29.4C40.5 27.6 38.9 26.4 37 26.4C35.2 26.4 33.8 27.4 33.5 29"
              fill="currentColor"
              fillOpacity="0.14"
            />
            <path d="M33.5 29V35.5" />
            <path d="M41 29.5V36" />
            {/* Tucked thumb */}
            <path d="M22.5 35.5H31C33 35.5 34.5 37 34.5 39C34.5 41 33 42.5 31 42.5H25" />
          </g>
        )}

        {value === 2 && (
          <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            {/* Index & Middle V-sign */}
            <path
              d="M27.5 30L22.5 12.2C21.9 10.1 23.1 7.9 25.2 7.3C27.3 6.7 29.5 7.9 30.1 10L34 25.5"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path
              d="M34 27L37.8 10.2C38.3 8.1 40.4 6.8 42.5 7.3C44.6 7.8 45.9 9.9 45.4 12L41.5 29"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path
              d="M24 30.5C21 31.5 19 34.3 19 37.5V41.5C19 48.4 24.6 54 31.5 54H36.5C43.1 54 48.5 48.6 48.5 42V32.5C48.5 30.3 46.7 28.5 44.5 28.5C43 28.5 41.8 29.3 41.2 30.5"
              fill="currentColor"
              fillOpacity="0.14"
            />
            <path d="M41.2 30.5V37" />
            <path d="M22.5 36.5H31.5C33.4 36.5 35 38 35 39.9C35 41.8 33.4 43.3 31.5 43.3H25.5" />
          </g>
        )}

        {value === 3 && (
          <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            {/* Index, Middle, Ring fingers */}
            <path
              d="M23.5 32L21 15C20.7 13 22.1 11.2 24.1 10.9C26.1 10.6 27.9 12 28.2 14L30.2 28"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path
              d="M30.2 28V11.2C30.2 9.2 31.8 7.5 33.8 7.5C35.8 7.5 37.5 9.2 37.5 11.2V28"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path
              d="M37.5 28.5L39.8 14.5C40.1 12.5 42 11.2 44 11.5C46 11.8 47.3 13.7 47 15.7L44.5 31"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path
              d="M23.5 32C20.5 32.8 18.5 35.5 18.5 38.8V42C18.5 48.9 24.1 54.5 31 54.5H37.5C43.8 54.5 49 49.4 49 43V34.5C49 32.4 47.3 30.7 45.2 30.7"
              fill="currentColor"
              fillOpacity="0.14"
            />
            <path d="M22.5 38.5H32C34 38.5 35.5 40 35.5 41.9C35.5 43.8 34 45.3 32 45.3H26" />
          </g>
        )}

        {value === 4 && (
          <g stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            {/* 4 fingers up */}
            <path
              d="M19.5 32V16C19.5 14.1 21 12.5 23 12.5C24.9 12.5 26.5 14.1 26.5 16V29"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path
              d="M26.5 29V11.5C26.5 9.6 28.1 8 30 8C31.9 8 33.5 9.6 33.5 11.5V28.5"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path
              d="M33.5 28.5V12.5C33.5 10.6 35.1 9 37 9C38.9 9 40.5 10.6 40.5 12.5V30"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path
              d="M40.5 30V17.5C40.5 15.6 42.1 14 44 14C45.9 14 47.5 15.6 47.5 17.5V41.5C47.5 48.7 41.7 54.5 34.5 54.5H30.5C23.8 54.5 18.5 49.2 18.5 42.5V35C18.5 33.3 19 32.4 19.5 32Z"
              fill="currentColor"
              fillOpacity="0.14"
            />
            {/* Thumb tucked across palm */}
            <path d="M22.5 38.5H33C34.9 38.5 36.5 40 36.5 41.9C36.5 43.8 34.9 45.3 33 45.3H25.5" />
          </g>
        )}

        {value === 5 && (
          <g stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
            {/* Open palm with all 5 digits */}
            <path
              d="M21 31V15.5C21 13.7 22.4 12.2 24.2 12.2C26 12.2 27.4 13.7 27.4 15.5V28.5"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path
              d="M27.4 28.5V11C27.4 9.2 28.8 7.8 30.6 7.8C32.4 7.8 33.8 9.2 33.8 11V28"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path
              d="M33.8 28V12.2C33.8 10.4 35.2 9 37 9C38.8 9 40.2 10.4 40.2 12.2V29.5"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path
              d="M40.2 29.5V17.5C40.2 15.7 41.6 14.3 43.4 14.3C45.2 14.3 46.6 15.7 46.6 17.5V41.5C46.6 48.7 40.8 54.5 33.6 54.5H30C24 54.5 19.6 50.2 18.2 44.5L13.5 35.2C12.7 33.6 13.4 31.6 15 30.8C16.6 30 18.5 30.7 19.4 32.3L21 35V31Z"
              fill="currentColor"
              fillOpacity="0.14"
            />
          </g>
        )}

        {value === 6 && (
          <g stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            {/* Classic Hand Cricket Thumbs-Up for 6 */}
            <path
              d="M26 28.5L29.2 13.8C29.8 11 32.3 9 35.1 9.2C37.5 9.4 39.2 11.6 38.8 14L36.5 25.5H45.5C48.3 25.5 50.5 27.7 50.5 30.5C50.5 31.8 50 33 49.1 33.9C50.1 34.8 50.7 36.1 50.7 37.5C50.7 39 50 40.4 48.9 41.3C49.6 42.2 50 43.3 50 44.5C50 47.3 47.8 49.5 45 49.5H28.5C24.4 49.5 21 46.1 21 42V32C21 30.1 22.5 28.5 24.5 28.5H26Z"
              fill="currentColor"
              fillOpacity="0.18"
            />
            <path d="M21 31.5H15.5C14.1 31.5 13 32.6 13 34V46.5C13 47.9 14.1 49 15.5 49H21" />
            <path d="M40 34H48.5" />
            <path d="M40 41.2H48.5" />
          </g>
        )}
      </g>
    </svg>
  );
};

export const CoinSVG: React.FC<{ side: CoinSide; className?: string }> = ({
  side,
  className = 'w-28 h-28',
}) => {
  const isHeads = side === 'HEADS';
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <defs>
        <radialGradient id={isHeads ? 'coinHeadsGrad' : 'coinTailsGrad'} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor={isHeads ? '#67E8F9' : '#6EE7B7'} />
          <stop offset="55%" stopColor={isHeads ? '#06B6D4' : '#10B981'} />
          <stop offset="100%" stopColor={isHeads ? '#0E7490' : '#047857'} />
        </radialGradient>
      </defs>
      <circle
        cx="60"
        cy="60"
        r="54"
        fill={`url(#${isHeads ? 'coinHeadsGrad' : 'coinTailsGrad'})`}
        stroke="#E2E8F0"
        strokeOpacity="0.55"
        strokeWidth="3"
      />
      <circle
        cx="60"
        cy="60"
        r="45"
        fill="none"
        stroke="#070B14"
        strokeOpacity="0.35"
        strokeWidth="2"
        strokeDasharray="6 4"
      />
      <text
        x="60"
        y="56"
        textAnchor="middle"
        fill="#070B14"
        fontSize="28"
        fontWeight="800"
        fontFamily="Outfit, sans-serif"
      >
        {isHeads ? 'H' : 'T'}
      </text>
      <text
        x="60"
        y="76"
        textAnchor="middle"
        fill="#070B14"
        fontSize="11"
        fontWeight="700"
        letterSpacing="2"
        fontFamily="JetBrains Mono, monospace"
      >
        {side}
      </text>
    </svg>
  );
};
