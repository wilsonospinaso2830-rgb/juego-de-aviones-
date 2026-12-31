import {
  Anchor,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Compass,
  Crosshair,
  Flame,
  Gamepad2,
  Home,
  Lock,
  Moon,
  Navigation,
  Radar,
  RotateCcw,
  Rocket,
  Sun,
  Sunrise,
  Unlock,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FlightHudData, TouchInputState, WeatherMode } from '../sim/types';

interface FlightHUDProps {
  hud: FlightHudData;
  onReturnHangar: () => void;
  onRespawn: () => void;
  onOpenMissions: () => void;
  onStartEngine: () => void;
  onQuickStart: () => void;
  onToggleBrake: () => void;
  onToggleCamera: () => void;
  onToggleGear: () => void;
  onToggleFlaps: () => void;
  onToggleMute: () => void;
  onFireMissile: () => void;
  onTouchChange: (patch: Partial<TouchInputState>) => void;
  onToggleInstructor: () => void;
  onToggleFreeLook: () => void;
  onSetTouchMode: (mode: 'joy' | 'aim') => void;
  onSetWeather: (mode: WeatherMode) => void;
  onToggleTailhook: () => void;
}

const WEATHER_CYCLE: WeatherMode[] = ['day', 'sunset', 'night', 'overcast'];
const WEATHER_LABEL: Record<WeatherMode, string> = {
  day: 'Día',
  sunset: 'Atardecer',
  night: 'Noche',
  overcast: 'Nublado',
};

export function FlightHUD({
  hud,
  onReturnHangar,
  onRespawn,
  onOpenMissions,
  onStartEngine,
  onQuickStart,
  onToggleBrake,
  onToggleCamera,
  onToggleGear,
  onToggleFlaps,
  onToggleMute,
  onFireMissile,
  onTouchChange,
  onToggleInstructor,
  onToggleFreeLook,
  onSetTouchMode,
  onSetWeather,
  onToggleTailhook,
}: FlightHUDProps) {
  const [showRadar, setShowRadar] = useState(true);
  const [showHelp, setShowHelp] = useState(true);
  const [touchMode, setTouchMode] = useState<'joy' | 'aim'>('joy');
  const [showTouch, setShowTouch] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window;
  });

  // Virtual joystick state (isolated pointerId for multi-touch)
  const joyRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });

  // Vertical throttle slider state (isolated pointerId)
  const thrRef = useRef<HTMLDivElement | null>(null);
  const thrPointerId = useRef<number | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setShowRadar((v) => !v);
      } else if (e.code === 'KeyH') {
        setShowHelp((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Ensure touch inputs reset cleanly if overlay is hidden or component unmounts
  useEffect(() => {
    if (!showTouch) {
      onTouchChange({ active: false, pitch: 0, roll: 0, throttle: null, firing: false });
      setJoyKnob({ x: 0, y: 0 });
    }
  }, [showTouch, onTouchChange]);

  useEffect(() => {
    return () => {
      onTouchChange({ active: false, pitch: 0, roll: 0, throttle: null, firing: false });
    };
  }, [onTouchChange]);

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    // Roll right = +X, Pitch up (pull stick down) = +Y
    onTouchChange({
      active: true,
      roll: dx / maxR,
      pitch: dy / maxR,
    });
  };

  const handleJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const handleJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    onTouchChange({ active: false, pitch: 0, roll: 0 });
  };

  const updateThrottle = (clientY: number) => {
    const el = thrRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    onTouchChange({ throttle: ratio });
  };

  const handleThrDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    thrPointerId.current = e.pointerId;
    updateThrottle(e.clientY);
  };

  const handleThrMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (thrPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateThrottle(e.clientY);
  };

  const handleThrUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (thrPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    thrPointerId.current = null;
    onTouchChange({ throttle: null });
  };

  const gearLabel = !hud.retractableGear
    ? 'FIJO'
    : hud.gearTransition > 0.92
    ? 'ABAJ'
    : hud.gearTransition < 0.08
    ? 'ARRIBA'
    : 'MOV';

  const flapsLabel = hud.flapsLevel === 0 ? '0%' : hud.flapsLevel === 1 ? '50%' : '100%';
  const cameraLabel = hud.cameraMode === 'cockpit' ? 'Cabina' : hud.cameraMode === 'orbit' ? 'Órbita' : 'Exterior';
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const heatPct = Math.max(0, Math.min(100, hud.gunHeat * 100));
  const showStartupPanel =
    hud.onGround && !hud.crashed && (hud.engineState !== 'running' || hud.parkingBrake);

  // Clamp mission waypoint inside radar rim
  const mDistNorm = Math.hypot(hud.mission.targetDx, hud.mission.targetDz);
  const mScale = mDistNorm > 0.96 ? 0.96 / mDistNorm : 1;
  const mRadarX = 50 + hud.mission.targetDx * mScale * 44;
  const mRadarZ = 50 + hud.mission.targetDz * mScale * 44;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden text-slate-100 select-none">
      {/* Projected 3D Target Lock Boxes */}
      {hud.targets.map((t) =>
        t.visible ? (
          <div
            key={t.id}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${t.x}%`, top: `${t.y}%` }}
          >
            <div
              className={`relative h-10 w-10 border-2 transition-colors ${
                t.locked
                  ? 'border-red-500'
                  : t.locking
                  ? 'border-amber-400'
                  : t.kind === 'sea'
                  ? 'border-amber-300/75'
                  : 'border-emerald-400/75'
              }`}
            >
              {t.locked && (
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono-hud text-[9px] font-bold text-red-400">
                  LOCK
                </div>
              )}
              {t.locking && (
                <div className="absolute -top-4 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono-hud text-[9px] font-bold text-amber-300">
                  {Math.round(t.lockProgress * 100)}%
                </div>
              )}
              <div className="absolute -bottom-5 left-1/2 flex -translate-x-1/2 flex-col items-center gap-0.5 whitespace-nowrap">
                <div className="h-1 w-10 overflow-hidden bg-black/60">
                  <div
                    className={`h-full ${t.hpRatio < 0.4 ? 'bg-red-500' : 'bg-amber-400'}`}
                    style={{ width: `${t.hpRatio * 100}%` }}
                  />
                </div>
                <span className="font-mono-hud text-[9px] text-white drop-shadow">
                  {(t.distance / 1000).toFixed(1)} km
                </span>
              </div>
            </div>
          </div>
        ) : null,
      )}

      {/* Predictive cannon lead pipper circles */}
      {!hud.crashed &&
        hud.targets.map((t) =>
          t.leadVisible && t.leadX !== undefined && t.leadY !== undefined ? (
            <div
              key={`${t.id}-lead`}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${t.leadX}%`, top: `${t.leadY}%` }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="8" fill="none" stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="3 2" />
                <circle cx="12" cy="12" r="1.8" fill="#fbbf24" />
              </svg>
            </div>
          ) : null,
        )}

      {/* Dashed vector guide line connecting nose boresight to Mouse Aim point (only when visibly separated) */}
      {hud.mouseAimVisible &&
        !hud.crashed &&
        hud.cameraMode !== 'cockpit' &&
        Math.hypot(hud.aimScreenX - hud.noseScreenX, hud.aimScreenY - hud.noseScreenY) > 2.2 && (
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <line
              x1={hud.noseScreenX}
              y1={hud.noseScreenY}
              x2={hud.aimScreenX}
              y2={hud.aimScreenY}
              stroke={hud.aimConeTarget ? '#fbbf24' : '#7dd3fc'}
              strokeWidth="0.16"
              strokeDasharray="1.1 0.9"
              strokeOpacity="0.65"
            />
          </svg>
        )}

      {/* Dynamic nose / weapon boresight reticle (tracks exact 3D aircraft axis) */}
      {hud.cameraMode !== 'cockpit' && !hud.crashed && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${hud.noseScreenX}%`, top: `${hud.noseScreenY}%` }}
        >
          <svg width="84" height="52" viewBox="0 0 84 52" className={hud.aimConeTarget ? 'opacity-95' : 'opacity-78'}>
            <path
              d="M 10 26 H 31 L 36 33 L 42 26 L 48 33 L 53 26 H 74"
              fill="none"
              stroke={hud.aimConeTarget ? '#f59e0b' : '#34d399'}
              strokeWidth="2"
            />
            <circle cx="42" cy="26" r="2.2" fill={hud.aimConeTarget ? '#f59e0b' : '#34d399'} />
            {hud.aimConeTarget && (
              <path
                d="M 28 12 H 22 V 40 H 28 M 56 12 H 62 V 40 H 56"
                fill="none"
                stroke="#fbbf24"
                strokeWidth="1.6"
              />
            )}
          </svg>
        </div>
      )}

      {/* War Thunder-style Mouse Aim target circle (hidden when touch joystick is active) */}
      {hud.mouseAimVisible && !hud.crashed && !(showTouch && touchMode === 'joy') && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${hud.aimScreenX}%`, top: `${hud.aimScreenY}%` }}
        >
          <svg
            width="44"
            height="44"
            viewBox="0 0 44 44"
            className={hud.aimClamped ? 'opacity-75' : 'opacity-92'}
          >
            <circle
              cx="22"
              cy="22"
              r="14"
              fill="none"
              stroke={hud.aimConeTarget ? '#fbbf24' : hud.instructorState === 'aoa_limit' ? '#f59e0b' : '#e0f2fe'}
              strokeWidth="1.6"
              strokeDasharray={hud.aimClamped ? '4 3' : undefined}
            />
            <line x1="22" y1="3" x2="22" y2="8" stroke="#e0f2fe" strokeWidth="1.5" />
            <line x1="22" y1="36" x2="22" y2="41" stroke="#e0f2fe" strokeWidth="1.5" />
            <line x1="3" y1="22" x2="8" y2="22" stroke="#e0f2fe" strokeWidth="1.5" />
            <line x1="36" y1="22" x2="41" y2="22" stroke="#e0f2fe" strokeWidth="1.5" />
            <circle
              cx="22"
              cy="22"
              r="1.8"
              fill={hud.aimConeTarget ? '#fbbf24' : '#38bdf8'}
            />
          </svg>
          {hud.aimConeTarget && (
            <span className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono-hud text-[8px] font-bold tracking-wider text-amber-300 drop-shadow">
              EN CONO
            </span>
          )}
        </div>
      )}

      {/* Warning banner (Stall, Rotate, Pull Up, Supersonic) */}
      {hud.warningText && !hud.crashed && !hud.mission.completed && (
        <div
          className={`pointer-events-none absolute top-[21%] left-1/2 -translate-x-1/2 rounded border px-3.5 py-1 font-display text-xs font-bold tracking-widest ${
            hud.stalling
              ? 'border-red-500/70 bg-[#2a0b0b]/90 text-red-300'
              : 'border-amber-400/50 bg-[#0b121c]/82 text-amber-300'
          }`}
        >
          {hud.warningText}
        </div>
      )}

      {/* Mission Complete Banner (non-blocking so pilot can keep flying) */}
      {hud.mission.completed && !hud.crashed && (
        <div className="pointer-events-auto absolute top-[18%] left-1/2 z-20 flex w-[92vw] max-w-md -translate-x-1/2 flex-col items-center rounded-lg border border-emerald-400/60 bg-[#0a1a16]/94 px-5 py-4 text-center shadow-2xl">
          <div className="flex items-center gap-2 text-emerald-300">
            <CheckCircle2 className="h-5 w-5" />
            <h2 className="font-display text-lg font-bold tracking-wider">
              Misión completada
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-200">{hud.mission.title}</p>
          <div className="mt-3.5 flex w-full gap-2">
            <button
              type="button"
              onClick={onRespawn}
              className="flex-1 rounded border border-white/20 bg-[#142530] px-3 py-1.5 font-display text-xs font-semibold text-white transition-colors hover:bg-[#1b3242] cursor-pointer"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={onOpenMissions}
              className="flex-1 rounded bg-emerald-500 px-3 py-1.5 font-display text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 cursor-pointer"
            >
              Misiones
            </button>
            <button
              type="button"
              onClick={onReturnHangar}
              className="flex-1 rounded border border-sky-400/40 bg-[#0f1f33] px-3 py-1.5 font-display text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500 hover:text-slate-950 cursor-pointer"
            >
              Hangar
            </button>
          </div>
        </div>
      )}

      {/* Top minimal flight bar */}
      <div className="flex items-start justify-between gap-2 px-3 pt-3 sm:gap-4 sm:px-5">
        {/* Aircraft status & active mission tracker */}
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-col gap-0.5 rounded border border-white/15 bg-[#0b121c]/82 px-3 py-1.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-display font-bold tracking-wide text-white">
                {hud.aircraftName}
              </span>
              <span className="font-mono-hud text-[11px] text-sky-400">
                {hud.score > 0 ? `${hud.score} pts` : hud.onGround ? 'En tierra' : 'En vuelo'}
              </span>
            </div>
            <div className="text-[10px] text-slate-400">
              {hud.onGround
                ? `${hud.groundSiteName} · Rotación ${Math.round(hud.vRotateKt)} kt`
                : `Cámara ${cameraLabel.toLowerCase()} · ${hud.kills} blancos`}
            </div>
          </div>

          {/* Active Mission Tracker */}
          <div className="flex max-w-[260px] flex-col gap-0.5 rounded border border-sky-400/35 bg-[#091522]/85 px-2.5 py-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-display text-[11px] font-bold tracking-wide text-sky-200">
                {hud.mission.title}
              </span>
              {hud.mission.total > 0 && (
                <span className="shrink-0 font-mono-hud text-[10px] text-emerald-300">
                  {hud.mission.progress}/{hud.mission.total}
                </span>
              )}
            </div>
            <div className="truncate text-[10px] text-slate-300">
              {hud.mission.objectiveText}
            </div>
            {hud.mission.hasTarget && !hud.mission.completed && (
              <div className="mt-0.5 flex items-center gap-1.5 font-mono-hud text-[10px] text-amber-300">
                <Navigation
                  className="h-3 w-3 shrink-0"
                  style={{ transform: `rotate(${hud.mission.relBearingDeg}deg)` }}
                />
                <span>{(hud.mission.distanceM / 1000).toFixed(1)} km</span>
                <span className="text-slate-400">
                  · {Math.round(hud.mission.bearingDeg).toString().padStart(3, '0')}°
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Heading Compass Tape + discrete Virtual Instructor status pill */}
        <div className="hidden flex-col items-center gap-1 sm:flex">
          <div className="rounded border border-white/15 bg-[#0b121c]/82 px-4 py-1.5 text-center">
            <div className="font-mono-hud text-[10px] tracking-widest text-slate-400">
              HDG · PITCH {hud.pitchDeg >= 0 ? `+${Math.round(hud.pitchDeg)}` : Math.round(hud.pitchDeg)}°
            </div>
            <div className="font-display text-lg font-bold tracking-widest text-emerald-300">
              {Math.round(hud.headingDeg).toString().padStart(3, '0')}°
            </div>
          </div>
          <div className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleInstructor}
              className={`rounded border px-2 py-0.5 font-mono-hud text-[9px] font-semibold tracking-wider transition-colors cursor-pointer ${
                !hud.instructorEnabled
                  ? 'border-red-400/50 bg-[#221014]/88 text-red-300'
                  : hud.freeLookActive
                  ? 'border-cyan-400/55 bg-[#0d1f2b]/88 text-cyan-200'
                  : hud.instructorState === 'aoa_limit'
                  ? 'border-amber-400/60 bg-[#241b0b]/88 text-amber-300'
                  : hud.instructorState === 'override'
                  ? 'border-sky-400/60 bg-[#0d2030]/88 text-sky-300'
                  : 'border-emerald-400/45 bg-[#0d201a]/88 text-emerald-300'
              }`}
              title="Alternar Instructor virtual (U)"
            >
              {!hud.instructorEnabled
                ? 'Instructor: Off (U)'
                : hud.freeLookActive
                ? 'Vista libre activa'
                : hud.instructorState === 'aoa_limit'
                ? 'Instructor: Límite AoA'
                : hud.instructorState === 'override'
                ? 'Instructor: Manual'
                : 'Instructor: Activo'}
            </button>
            <button
              type="button"
              onClick={onToggleFreeLook}
              className={`rounded border px-2 py-0.5 font-mono-hud text-[9px] transition-colors cursor-pointer whitespace-nowrap ${
                hud.freeLookActive
                  ? 'border-cyan-400/60 bg-[#102b38]/90 text-cyan-200'
                  : 'border-white/15 bg-[#0b121c]/82 text-slate-300 hover:text-white'
              }`}
              title="Cámara libre de inspección (Mantén clic derecho o C)"
            >
              Vista libre (C)
            </button>
          </div>
        </div>

        {/* Action controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenMissions}
            className="inline-flex items-center gap-1.5 rounded border border-sky-400/45 bg-[#0f2236]/90 px-2.5 py-1.5 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500 hover:text-slate-950 whitespace-nowrap cursor-pointer"
            title="Centro de Misiones"
          >
            <Compass className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Misiones</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const next = WEATHER_CYCLE[(WEATHER_CYCLE.indexOf(hud.weather) + 1) % WEATHER_CYCLE.length];
              onSetWeather(next);
            }}
            className="inline-flex items-center gap-1.5 rounded border border-white/15 bg-[#0b121c]/85 px-2 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#172336] whitespace-nowrap cursor-pointer"
            title={`Clima: ${WEATHER_LABEL[hud.weather]}`}
          >
            {hud.weather === 'day' && <Sun className="h-3.5 w-3.5 text-amber-300" />}
            {hud.weather === 'sunset' && <Sunrise className="h-3.5 w-3.5 text-orange-400" />}
            {hud.weather === 'night' && <Moon className="h-3.5 w-3.5 text-sky-300" />}
            {hud.weather === 'overcast' && <Cloud className="h-3.5 w-3.5 text-slate-300" />}
            <span className="hidden lg:inline">{WEATHER_LABEL[hud.weather]}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowTouch((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded border px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              showTouch
                ? 'border-sky-400/60 bg-[#10263b]/90 text-sky-300'
                : 'border-white/15 bg-[#0b121c]/85 text-slate-300 hover:bg-[#172336]'
            }`}
            title="Controles táctiles"
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Táctil</span>
          </button>
          <button
            type="button"
            onClick={onToggleCamera}
            className="inline-flex items-center gap-1.5 rounded border border-white/15 bg-[#0b121c]/85 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#172336] whitespace-nowrap cursor-pointer"
            title="Alternar cámara (V)"
          >
            <Camera className="h-3.5 w-3.5 text-sky-400" />
            <span key={hud.cameraMode} className="hidden md:inline">
              {cameraLabel}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowRadar((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              showRadar
                ? 'border-emerald-400/50 bg-[#122620]/90 text-emerald-300'
                : 'border-white/15 bg-[#0b121c]/85 text-slate-300 hover:bg-[#172336]'
            }`}
            title="Radar táctico (Tab)"
          >
            <Radar className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Radar</span>
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            className="inline-flex items-center rounded border border-white/15 bg-[#0b121c]/85 p-1.5 text-slate-200 transition-colors hover:bg-[#172336] cursor-pointer"
            title={hud.muted ? 'Activar audio' : 'Silenciar audio'}
          >
            {hud.muted ? (
              <VolumeX key="hud-muted" className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <Volume2 key="hud-audio" className="h-3.5 w-3.5 text-sky-400" />
            )}
          </button>
          <button
            type="button"
            onClick={onRespawn}
            className="inline-flex items-center gap-1 rounded border border-white/15 bg-[#0b121c]/85 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#172336] whitespace-nowrap cursor-pointer"
            title="Reiniciar en pista"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Reiniciar</span>
          </button>
          <button
            type="button"
            onClick={onReturnHangar}
            className="inline-flex items-center gap-1.5 rounded border border-sky-400/50 bg-[#0f1f33]/90 px-3 py-1.5 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500 hover:text-slate-950 whitespace-nowrap cursor-pointer"
          >
            <Home className="h-3.5 w-3.5" />
            <span>Hangar</span>
          </button>
        </div>
      </div>

      {/* Left telemetry strip: SPD / THR / MACH / G-FORCE */}
      <div
        className={`absolute left-3 flex flex-col gap-1.5 sm:left-5 ${
          showTouch ? 'top-16' : 'top-1/2 -translate-y-1/2'
        }`}
      >
        <TelemetryBox label="SPD" value={`${Math.round(hud.speedKt)}`} unit="kt" accent="text-sky-300" />
        <TelemetryBox
          label={hud.afterburnerActive ? 'THR · AB' : 'THR'}
          value={`${Math.round(hud.throttlePct)}`}
          unit="%"
          accent={hud.afterburnerActive ? 'text-orange-400' : hud.throttlePct > 75 ? 'text-amber-300' : 'text-emerald-300'}
        />
        <TelemetryBox
          label="MACH"
          value={hud.mach.toFixed(2)}
          unit=""
          accent={hud.supersonic ? 'text-violet-300' : 'text-slate-100'}
        />
        <TelemetryBox
          label="G-FORCE"
          value={hud.gForce.toFixed(1)}
          unit="G"
          accent={hud.gForce > 5.5 ? 'text-amber-300' : 'text-slate-200'}
        />
      </div>

      {/* Right telemetry strip: ALT / GEAR / FLAPS / HP / AMMO */}
      <div
        className={`absolute right-3 flex flex-col gap-1.5 sm:right-5 ${
          showTouch ? 'top-16' : 'top-1/2 -translate-y-1/2'
        }`}
      >
        <TelemetryBox label="ALT" value={`${Math.round(hud.altFt)}`} unit="ft" accent="text-emerald-300" />
        <button
          type="button"
          onClick={onToggleGear}
          className="pointer-events-auto flex w-[104px] flex-col rounded border border-white/15 bg-[#0b121c]/82 px-2.5 py-1.5 text-left transition-colors hover:border-white/30 cursor-pointer"
          title="Tren de aterrizaje (G)"
        >
          <span className="font-mono-hud text-[9px] tracking-wider text-slate-400">GEAR</span>
          <span
            className={`font-mono-hud text-sm font-semibold ${
              hud.gearDown ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            {gearLabel}
          </span>
        </button>
        <button
          type="button"
          onClick={onToggleFlaps}
          className="pointer-events-auto flex w-[104px] flex-col rounded border border-white/15 bg-[#0b121c]/82 px-2.5 py-1.5 text-left transition-colors hover:border-white/30 cursor-pointer"
          title="Flaps (B)"
        >
          <span className="font-mono-hud text-[9px] tracking-wider text-slate-400">FLAPS</span>
          <span
            className={`font-mono-hud text-sm font-semibold ${
              hud.flapsLevel > 0 ? 'text-sky-300' : 'text-slate-200'
            }`}
          >
            {flapsLabel}
          </span>
        </button>
        <div className="flex w-[104px] flex-col rounded border border-white/15 bg-[#0b121c]/82 px-2.5 py-1.5">
          <div className="flex items-center justify-between font-mono-hud text-[9px] text-slate-400">
            <span>FUEL</span>
            <span className={hud.fuelPct < 20 ? 'text-red-400 font-bold' : 'text-sky-200'}>
              {Math.round(hud.fuelPct)}%
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-sm bg-white/15">
            <div
              className={`h-full ${hud.fuelPct < 20 ? 'bg-red-500' : 'bg-sky-400'}`}
              style={{ width: `${Math.max(0, Math.min(100, hud.fuelPct))}%` }}
            />
          </div>
        </div>
        {hud.hasTailhook && (
          <button
            type="button"
            onClick={onToggleTailhook}
            className={`pointer-events-auto flex w-[104px] flex-col items-start rounded border px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
              hud.arrestedWire
                ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-300'
                : hud.tailhookDown
                ? 'border-amber-400/70 bg-amber-500/20 text-amber-300'
                : 'border-white/15 bg-[#0b121c]/82 text-slate-200 hover:border-white/30'
            }`}
            title="Gancho de apontaje (T)"
          >
            <span className="inline-flex items-center gap-1 font-mono-hud text-[9px] tracking-wider text-slate-400">
              <Anchor className="h-3 w-3 shrink-0" />
              <span>GANCHO</span>
            </span>
            <span className="font-mono-hud text-sm font-semibold">
              {hud.arrestedWire ? 'CABLE' : hud.tailhookDown ? 'ABAJO' : 'ARRIBA'}
            </span>
          </button>
        )}
        {hud.spoilersActive && (
          <div className="flex w-[104px] items-center justify-center rounded border border-amber-400/60 bg-[#2a1d0b]/85 px-2 py-1 font-mono-hud text-[9px] font-bold tracking-wider text-amber-300">
            SPOILERS
          </div>
        )}
        <div className="flex w-[104px] flex-col rounded border border-white/15 bg-[#0b121c]/82 px-2.5 py-1.5">
          <div className="flex items-center justify-between font-mono-hud text-[9px] text-slate-400">
            <span>HP</span>
            <span className="text-slate-200">{hud.hp}</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-sm bg-white/15">
            <div
              className={`h-full ${hpPct < 35 ? 'bg-red-500' : 'bg-emerald-400'}`}
              style={{ width: `${hpPct}%` }}
            />
          </div>
        </div>
        {(hud.hasCannon || hud.hasMissiles) && (
          <div className="flex w-[104px] flex-col gap-1 rounded border border-white/15 bg-[#0b121c]/82 px-2.5 py-1.5">
            {hud.hasCannon && (
              <>
                <div className="flex items-center justify-between font-mono-hud text-[10px]">
                  <span className="text-slate-400">CAN</span>
                  <span className={hud.gunOverheated ? 'text-red-400 font-bold' : 'text-amber-200'}>
                    {hud.cannonAmmo}
                  </span>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-sm bg-white/15">
                  <div
                    className={`h-full ${
                      hud.gunOverheated
                        ? 'bg-red-500'
                        : heatPct > 70
                        ? 'bg-orange-400'
                        : 'bg-amber-300'
                    }`}
                    style={{ width: `${heatPct}%` }}
                  />
                </div>
                {hud.gunOverheated && (
                  <span className="font-mono-hud text-[8px] font-bold tracking-wider text-red-400">
                    CALENTADO
                  </span>
                )}
              </>
            )}
            {hud.hasMissiles && (
              <div className="flex items-center justify-between font-mono-hud text-[10px]">
                <span className="text-slate-400">MSL</span>
                <span className="text-sky-300">
                  {hud.missileAmmo}/{hud.maxMissileAmmo}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Cold-Start Ignition & Parking Brake Strip (on runway while off/starting/braked) */}
      {showStartupPanel && (
        <div
          className={`pointer-events-auto absolute left-1/2 z-20 flex w-[92vw] max-w-xl -translate-x-1/2 flex-wrap items-center justify-center gap-2.5 rounded-md border border-amber-400/45 bg-[#0b131e]/92 px-3.5 py-2.5 shadow-xl ${
            showTouch ? 'bottom-56 sm:bottom-44' : 'bottom-20'
          }`}
        >
          <div className="flex items-center gap-2 pr-1">
            <span className="font-mono-hud text-[10px] tracking-wider text-slate-400">
              RPM
            </span>
            <div className="h-2 w-16 overflow-hidden rounded-sm bg-white/15">
              <div
                className={`h-full transition-none ${
                  hud.engineState === 'running'
                    ? 'bg-emerald-400'
                    : hud.engineState === 'starting'
                    ? 'bg-amber-400'
                    : 'bg-slate-500'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, hud.engineRpmPct))}%` }}
              />
            </div>
            <span className="w-8 font-mono-hud text-[10px] font-semibold text-slate-200">
              {Math.round(hud.engineRpmPct)}%
            </span>
          </div>

          {hud.engineState === 'off' && (
            <button
              type="button"
              onClick={onStartEngine}
              className="inline-flex items-center gap-1.5 rounded bg-emerald-500 px-3 py-1.5 font-display text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 whitespace-nowrap cursor-pointer"
            >
              <Flame className="h-3.5 w-3.5" />
              <span>Encender (I)</span>
            </button>
          )}

          {hud.engineState === 'starting' && (
            <span className="inline-flex items-center gap-1.5 rounded border border-amber-400/50 bg-amber-500/15 px-3 py-1 font-mono-hud text-[11px] font-semibold text-amber-300 whitespace-nowrap">
              <Flame className="h-3.5 w-3.5" />
              <span>Arrancando...</span>
            </span>
          )}

          {hud.engineState !== 'running' && (
            <button
              type="button"
              onClick={onQuickStart}
              className="inline-flex items-center gap-1.5 rounded border border-sky-400/50 bg-[#11263d] px-3 py-1.5 font-display text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500 hover:text-slate-950 whitespace-nowrap cursor-pointer"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Arranque rápido (K)</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleBrake}
            className={`inline-flex items-center gap-1.5 rounded border px-3 py-1.5 font-mono-hud text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              hud.parkingBrake
                ? 'border-red-400/55 bg-red-500/20 text-red-300 hover:bg-red-500/30'
                : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
            }`}
          >
            {hud.parkingBrake ? (
              <Lock key="brk-on" className="h-3 w-3" />
            ) : (
              <Unlock key="brk-off" className="h-3 w-3" />
            )}
            <span key={hud.parkingBrake ? 'lbl-on' : 'lbl-off'}>
              Freno: {hud.parkingBrake ? 'PUESTO' : 'LIBRE'} (P)
            </span>
          </button>
        </div>
      )}

      {/* Multi-touch Mobile Controls Overlay (auto-visible on touch screens or toggled) */}
      {showTouch && !hud.crashed && (
        <div className="pointer-events-none absolute inset-x-0 bottom-20 z-20 flex items-end justify-between px-4 sm:bottom-6 sm:px-6">
          {/* Left: Mode switcher (JOY / AIM) + Virtual Joystick when in JOY mode */}
          <div className="flex flex-col items-start gap-2">
            <div className="pointer-events-auto flex overflow-hidden rounded border border-white/20 bg-[#0b121c]/88 font-mono-hud text-[9px] font-bold">
              <button
                type="button"
                onClick={() => {
                  setTouchMode('joy');
                  onSetTouchMode('joy');
                }}
                className={`px-2.5 py-1 transition-colors cursor-pointer ${
                  touchMode === 'joy' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                JOY
              </button>
              <button
                type="button"
                onClick={() => {
                  setTouchMode('aim');
                  onSetTouchMode('aim');
                  onTouchChange({ active: false, pitch: 0, roll: 0 });
                  setJoyKnob({ x: 0, y: 0 });
                }}
                className={`px-2.5 py-1 transition-colors cursor-pointer ${
                  touchMode === 'aim' ? 'bg-emerald-400 text-slate-950' : 'text-slate-300'
                }`}
              >
                AIM
              </button>
            </div>
            {touchMode === 'joy' ? (
              <div
                ref={joyRef}
                onPointerDown={handleJoyDown}
                onPointerMove={handleJoyMove}
                onPointerUp={handleJoyUp}
                onPointerCancel={handleJoyUp}
                className="pointer-events-auto relative flex h-32 w-32 touch-none items-center justify-center rounded-full border-2 border-white/25 bg-[#0b121c]/65"
              >
                <div className="h-16 w-16 rounded-full border border-white/15" />
                <div className="absolute top-2 font-mono-hud text-[8px] text-slate-400">PICAR</div>
                <div className="absolute bottom-2 font-mono-hud text-[8px] text-slate-400">SUBIR</div>
                <div
                  className="absolute h-12 w-12 rounded-full border-2 border-sky-400 bg-sky-500/35 shadow-lg"
                  style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
                />
              </div>
            ) : (
              <div className="rounded border border-emerald-400/35 bg-[#0b1a18]/80 px-2.5 py-1.5 font-mono-hud text-[9px] text-emerald-200">
                Arrastra pantalla para apuntar
              </div>
            )}
          </div>

          {/* Right: Ergonomic buttons + Vertical Throttle Slider (0-100% with >85% AB zone) */}
          <div className="flex items-end gap-3">
            <div className="grid grid-cols-2 gap-2">
              {hud.hasCannon && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onTouchChange({ firing: true });
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    onTouchChange({ firing: false });
                  }}
                  onPointerLeave={() => onTouchChange({ firing: false })}
                  onPointerCancel={() => onTouchChange({ firing: false })}
                  className="pointer-events-auto flex h-12 w-16 touch-none flex-col items-center justify-center rounded border border-amber-400/50 bg-[#261a0b]/85 text-amber-300 active:bg-amber-500 active:text-slate-950"
                >
                  <Crosshair className="h-4 w-4" />
                  <span className="font-mono-hud text-[9px] font-bold">FUEGO</span>
                </button>
              )}
              {hud.hasMissiles && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onFireMissile();
                  }}
                  className="pointer-events-auto flex h-12 w-16 touch-none flex-col items-center justify-center rounded border border-red-400/50 bg-[#291010]/85 text-red-300 active:bg-red-500 active:text-white"
                >
                  <Rocket className="h-4 w-4" />
                  <span className="font-mono-hud text-[9px] font-bold">MISIL</span>
                </button>
              )}
              <button
                type="button"
                onClick={onToggleGear}
                className="pointer-events-auto flex h-10 w-16 items-center justify-center rounded border border-white/20 bg-[#0b121c]/85 font-mono-hud text-[10px] font-semibold text-emerald-300"
              >
                TREN
              </button>
              <button
                type="button"
                onClick={onToggleFlaps}
                className="pointer-events-auto flex h-10 w-16 items-center justify-center rounded border border-white/20 bg-[#0b121c]/85 font-mono-hud text-[10px] font-semibold text-sky-300"
              >
                FLAPS
              </button>
              <button
                type="button"
                onClick={onToggleCamera}
                className="pointer-events-auto flex h-10 w-16 items-center justify-center rounded border border-white/20 bg-[#0b121c]/85 font-mono-hud text-[10px] font-semibold text-slate-200"
              >
                CÁM
              </button>
              <button
                type="button"
                onClick={() => setShowRadar((v) => !v)}
                className="pointer-events-auto flex h-10 w-16 items-center justify-center rounded border border-white/20 bg-[#0b121c]/85 font-mono-hud text-[10px] font-semibold text-emerald-200"
              >
                RADAR
              </button>
            </div>

            {/* Vertical Throttle Slider */}
            <div
              ref={thrRef}
              onPointerDown={handleThrDown}
              onPointerMove={handleThrMove}
              onPointerUp={handleThrUp}
              onPointerCancel={handleThrUp}
              className="pointer-events-auto relative h-36 w-12 touch-none overflow-hidden rounded border border-white/25 bg-[#0b121c]/85"
            >
              {/* Afterburner >85% top zone */}
              <div className="absolute inset-x-0 top-0 h-[15%] border-b border-orange-400/70 bg-orange-500/25 text-center font-mono-hud text-[8px] font-bold text-orange-300">
                AB
              </div>
              {/* Fill */}
              <div
                className={`absolute inset-x-0 bottom-0 transition-none ${
                  hud.throttlePct > 85 ? 'bg-orange-500/65' : 'bg-emerald-500/55'
                }`}
                style={{ height: `${hud.throttlePct}%` }}
              />
              {/* Thumb bar */}
              <div
                className="absolute inset-x-0 h-2 -translate-y-1/2 bg-white shadow"
                style={{ bottom: `${Math.max(2, Math.min(98, hud.throttlePct))}%` }}
              />
              <span className="pointer-events-none absolute right-0 bottom-1 left-0 text-center font-mono-hud text-[9px] font-bold text-white drop-shadow">
                {Math.round(hud.throttlePct)}%
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Bottom area: Tactical Radar (left), Collapsible Controls Strip (center), ILS Indicator (right) */}
      {!showTouch && (
        <div className="pointer-events-none absolute right-4 bottom-3 left-4 flex items-end justify-between gap-3 sm:right-5 sm:left-5">
          {/* Tactical Radar / Compass */}
          <div className="w-[126px] shrink-0">
            {showRadar && (
              <div className="relative h-[126px] w-[126px] rounded-full border border-emerald-400/40 bg-[#081217]/88">
                <div className="absolute inset-4 rounded-full border border-emerald-400/20" />
                <div className="absolute top-0 bottom-0 left-1/2 w-px bg-emerald-400/18" />
                <div className="absolute right-0 left-0 top-1/2 h-px bg-emerald-400/18" />
                {/* Player marker */}
                <div className="absolute top-1/2 left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-300" />
                {/* Contacts */}
                {hud.radarContacts.map((c) => (
                  <div
                    key={c.id}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                      c.kind === 'carrier'
                        ? 'h-2.5 w-2.5 bg-sky-400'
                        : c.kind === 'runway'
                        ? 'h-2 w-3 bg-slate-200'
                        : c.kind === 'neutral'
                        ? 'h-2 w-2 rounded-full border border-sky-200 bg-sky-400/75'
                        : c.kind === 'sea'
                        ? 'h-2 w-2 rotate-45 bg-amber-400'
                        : c.locked
                        ? 'h-2.5 w-2.5 rounded-full bg-red-500'
                        : 'h-2 w-2 rounded-full bg-orange-400'
                    }`}
                    style={{ left: `${50 + c.dx * 44}%`, top: `${50 + c.dz * 44}%` }}
                    title={c.label}
                  />
                ))}
                {/* Active mission waypoint diamond */}
                {hud.mission.hasTarget && !hud.mission.completed && (
                  <div
                    className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-white bg-cyan-400 shadow"
                    style={{ left: `${mRadarX}%`, top: `${mRadarZ}%` }}
                    title={hud.mission.title}
                  />
                )}
                <span className="absolute bottom-1 left-1/2 -translate-x-1/2 font-mono-hud text-[9px] text-emerald-300/80">
                  4.5 KM
                </span>
              </div>
            )}
          </div>

          {/* Collapsible bottom control legend */}
          <div className="hidden flex-col items-center sm:flex">
            <button
              type="button"
              onClick={() => setShowHelp((v) => !v)}
              className="pointer-events-auto mb-0.5 inline-flex items-center gap-1 rounded-t border border-b-0 border-white/15 bg-[#0b121c]/82 px-2.5 py-0.5 text-[10px] text-slate-300 hover:text-white cursor-pointer"
            >
              {showHelp ? (
                <span key="help-open" className="inline-flex items-center gap-1">
                  <ChevronDown className="h-3 w-3" />
                  <span>Controles</span>
                </span>
              ) : (
                <span key="help-closed" className="inline-flex items-center gap-1">
                  <ChevronUp className="h-3 w-3" />
                  <span>Controles</span>
                </span>
              )}
            </button>
            {showHelp && (
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 rounded border border-white/15 bg-[#0b121c]/82 px-3 py-1.5 font-mono-hud text-[10px] text-slate-300">
                <span>Ratón: Apuntar</span>
                <span>Clic der./C: Cám. libre</span>
                <span>U: Instructor</span>
                <span>I/K: Encender</span>
                <span>P: Freno</span>
                <span>Shift/Espacio: Acelerar</span>
                <span>X/Ctrl: Frenar</span>
                <span>W/S: Cabeceo</span>
                <span>A/D: Alabeo</span>
                <span>Q/E: Timón</span>
                <span>G: Tren</span>
                <span>B: Flaps</span>
                {hud.hasTailhook && <span>T: Gancho</span>}
                <span>V: Cámara</span>
                {hud.hasCannon && <span>F: Cañón</span>}
                {hud.hasMissiles && <span>R: Misil</span>}
                <span>Tab: Radar</span>
              </div>
            )}
          </div>

          {/* ILS Approach Indicator */}
          <div className="flex w-[144px] shrink-0 flex-col rounded border border-white/15 bg-[#0b121c]/88 p-2">
            <div className="flex items-center justify-between font-mono-hud text-[9px]">
              <span className={hud.ils.aligned ? 'text-emerald-300 font-bold' : 'text-sky-300'}>
                ILS {hud.ils.aligned ? 'ALIN' : ''}
              </span>
              <span className="text-slate-300">{hud.ils.distanceNm.toFixed(1)} NM</span>
            </div>
            <div className="relative mt-1.5 h-[56px] w-full overflow-hidden rounded-sm border border-white/15 bg-[#070d14]">
              <div className="absolute top-0 bottom-0 left-1/2 w-px bg-white/15" />
              <div className="absolute right-0 left-0 top-1/2 h-px bg-white/15" />
              {/* Localizer vertical needle */}
              <div
                className="absolute top-1 bottom-1 w-0.5 bg-sky-400"
                style={{ left: `${50 + hud.ils.localizer * 42}%` }}
              />
              {/* Glide slope horizontal needle */}
              <div
                className="absolute right-2 left-2 h-0.5 bg-amber-400"
                style={{ top: `${50 + hud.ils.glideSlope * 40}%` }}
              />
            </div>
            <span className="mt-1 truncate font-mono-hud text-[9px] text-slate-400">
              {hud.ils.siteName}
            </span>
          </div>
        </div>
      )}

      {/* Compact radar while touch controls are active */}
      {showTouch && showRadar && (
        <div className="pointer-events-none absolute top-[15.5rem] left-3">
          <div className="relative h-[88px] w-[88px] rounded-full border border-emerald-400/40 bg-[#081217]/82">
            <div className="absolute top-0 bottom-0 left-1/2 w-px bg-emerald-400/20" />
            <div className="absolute right-0 left-0 top-1/2 h-px bg-emerald-400/20" />
            <div className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-300" />
            {hud.radarContacts.map((c) => (
              <div
                key={c.id}
                className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                  c.kind === 'carrier'
                    ? 'h-2 w-2 bg-sky-400'
                    : c.kind === 'runway'
                    ? 'h-1.5 w-2.5 bg-slate-200'
                    : c.kind === 'neutral'
                    ? 'h-1.5 w-1.5 rounded-full bg-sky-300'
                    : c.kind === 'sea'
                    ? 'h-1.5 w-1.5 rotate-45 bg-amber-400'
                    : c.locked
                    ? 'h-2 w-2 rounded-full bg-red-500'
                    : 'h-1.5 w-1.5 rounded-full bg-orange-400'
                }`}
                style={{ left: `${50 + c.dx * 44}%`, top: `${50 + c.dz * 44}%` }}
              />
            ))}
            {hud.mission.hasTarget && !hud.mission.completed && (
              <div
                className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-white bg-cyan-400"
                style={{ left: `${mRadarX}%`, top: `${mRadarZ}%` }}
              />
            )}
          </div>
        </div>
      )}

      {/* Crash / Respawn Overlay */}
      {hud.crashed && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#060a10]/70">
          <div className="flex w-full max-w-sm flex-col items-center rounded-lg border border-red-500/40 bg-[#0d141f] p-6 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold tracking-wider text-red-400">
              Aeronave perdida
            </h2>
            <p className="mt-1.5 text-sm text-slate-300">{hud.crashReason}</p>
            <div className="mt-5 flex w-full gap-3">
              <button
                type="button"
                onClick={onRespawn}
                className="flex-1 rounded-md bg-sky-500 px-4 py-2.5 font-display text-sm font-bold text-slate-950 transition-colors hover:bg-sky-400 cursor-pointer"
              >
                Reintentar
              </button>
              <button
                type="button"
                onClick={onReturnHangar}
                className="flex-1 rounded-md border border-white/20 bg-[#172233] px-4 py-2.5 font-display text-sm font-semibold text-white transition-colors hover:bg-[#1f2e45] cursor-pointer"
              >
                Hangar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TelemetryBox({
  label,
  value,
  unit,
  accent,
}: {
  label: string;
  value: string;
  unit: string;
  accent: string;
}) {
  return (
    <div className="flex w-[104px] flex-col rounded border border-white/15 bg-[#0b121c]/82 px-2.5 py-1.5">
      <span className="font-mono-hud text-[9px] tracking-wider text-slate-400">{label}</span>
      <div className="flex items-baseline gap-1">
        <span className={`font-mono-hud text-base font-semibold leading-tight ${accent}`}>
          {value}
        </span>
        {unit && <span className="font-mono-hud text-[10px] text-slate-400">{unit}</span>}
      </div>
    </div>
  );
}
