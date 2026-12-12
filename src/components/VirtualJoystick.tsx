import React, { useRef, useState } from 'react';

interface VirtualJoystickProps {
  onChange: (x: number, y: number) => void;
  disabled?: boolean;
}

const RADIUS = 44;

export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  onChange,
  disabled = false,
}) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > RADIUS) {
      dx = (dx / dist) * RADIUS;
      dy = (dy / dist) * RADIUS;
    }
    setKnob({ x: dx, y: dy });
    onChange(dx / RADIUS, dy / RADIUS);
  };

  const reset = () => {
    pointerIdRef.current = null;
    setActive(false);
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
  };

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="Move character joystick"
      onPointerDown={(e) => {
        if (disabled) return;
        e.stopPropagation();
        pointerIdRef.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        setActive(true);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (disabled || pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        reset();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        reset();
      }}
      className={`relative flex h-28 w-28 touch-none select-none items-center justify-center rounded-full border transition-colors sm:h-32 sm:w-32 ${
        active
          ? 'border-cyan-400/85 bg-slate-900/85 shadow-[0_0_24px_-4px_rgba(34,211,238,0.5)]'
          : 'border-cyan-500/40 bg-slate-950/75'
      }`}
    >
      {/* Crosshair ring guides */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-cyan-400/25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-px w-16 bg-cyan-400/15"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-16 w-px bg-cyan-400/15"
      />

      {/* Draggable thumb puck */}
      <div
        style={{
          transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
        }}
        className={`pointer-events-none flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
          active
            ? 'border-cyan-200 bg-cyan-400/90 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.8)]'
            : 'border-cyan-400/70 bg-cyan-500/35 text-cyan-200'
        }`}
      >
        <span className="text-[10px] font-bold tracking-wider">MOVE</span>
      </div>
    </div>
  );
};
