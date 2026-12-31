import { Compass, Play, X } from 'lucide-react';
import { MISSION_LIST } from '../sim/missions';
import type { AircraftId, MissionId } from '../sim/types';

interface MissionModalProps {
  activeMissionId: MissionId;
  selectedAircraftId: AircraftId;
  onClose: () => void;
  onSelectMission: (id: MissionId, autoSelectAircraft: boolean) => void;
}

export function MissionModal({
  activeMissionId,
  selectedAircraftId,
  onClose,
  onSelectMission,
}: MissionModalProps) {
  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#060b12]/78 p-4">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-white/15 bg-[#0c131e] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Compass className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="font-display text-xl font-bold tracking-wide text-white">
                Centro de Misiones
              </h2>
              <p className="text-xs text-slate-400">
                Elige un escenario de vuelo. Cada misión inicia apagada y a 0 kt en su pista o cubierta asignada.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-white/15 bg-[#152030] p-1.5 text-slate-300 transition-colors hover:bg-[#1e2d42] hover:text-white cursor-pointer"
            title="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Grid of 6 missions */}
        <div className="grid gap-3 overflow-y-auto p-5 sm:grid-cols-2 lg:grid-cols-3">
          {MISSION_LIST.map((m) => {
            const isActive = m.id === activeMissionId;
            const currentIsRec = m.recommendedAircraft.includes(selectedAircraftId);
            const diffColor =
              m.difficulty === 'Fácil'
                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
                : m.difficulty === 'Media'
                ? 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                : 'border-amber-400/40 bg-amber-500/15 text-amber-300';

            return (
              <div
                key={m.id}
                className={`flex flex-col justify-between rounded-md border p-4 transition-colors ${
                  isActive
                    ? 'border-sky-400/75 bg-[#132136]'
                    : 'border-white/10 bg-[#101826] hover:border-white/25'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-display text-base font-bold tracking-wide text-white">
                      {m.title}
                    </h3>
                    <span
                      className={`shrink-0 rounded border px-1.5 py-0.5 font-mono-hud text-[9px] font-semibold uppercase ${diffColor}`}
                    >
                      {m.difficulty}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium" style={{ color: m.accent }}>
                    {m.subtitle}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-slate-300/90">
                    {m.objective}
                  </p>
                  <div className="mt-3 font-mono-hud text-[10px] text-slate-400">
                    Sugerido: <span className="text-slate-200">{m.recommendedLabel}</span>
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectMission(m.id, true)}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded bg-sky-500 px-3 py-2 font-display text-xs font-bold tracking-wider text-slate-950 transition-colors hover:bg-sky-400 cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Iniciar misión</span>
                  </button>
                  {!currentIsRec && m.id !== 'free' && (
                    <button
                      type="button"
                      onClick={() => onSelectMission(m.id, false)}
                      className="w-full rounded border border-white/15 bg-[#172336] px-2 py-1 text-[10px] font-medium text-slate-300 transition-colors hover:bg-[#1f2f47] cursor-pointer"
                    >
                      Usar aeronave actual
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
