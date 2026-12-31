import { Cloud, Compass, Moon, Play, Sun, Sunrise, Volume2, VolumeX, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { AIRCRAFT_ORDER, AIRCRAFT_SPECS } from '../aircraft/aircraftSpecs';
import { MISSIONS_BY_ID } from '../flight/missions';
import type { AircraftId, HangarCategory, MissionId, WeatherMode } from '../types';

interface HangarUIProps {
  selectedId: AircraftId;
  activeMissionId: MissionId;
  weather: WeatherMode;
  muted: boolean;
  onSelect: (id: AircraftId) => void;
  onLaunch: () => void;
  onOpenMissions: () => void;
  onSetWeather: (mode: WeatherMode) => void;
  onToggleMute: () => void;
}

const WEATHER_OPTIONS: { id: WeatherMode; label: string }[] = [
  { id: 'day', label: 'Día' },
  { id: 'sunset', label: 'Atardecer' },
  { id: 'night', label: 'Noche' },
  { id: 'overcast', label: 'Nublado' },
];

const CATEGORY_TABS: { id: HangarCategory; label: string; ids?: AircraftId[] }[] = [
  { id: 'all', label: 'Todas' },
  { id: 'civil', label: 'Civil', ids: ['cessna', 'b737', 'b777'] },
  { id: 'classic_transport', label: 'Clásico/Transporte', ids: ['p51d', 'c130'] },
  { id: 'naval', label: 'Caza Naval', ids: ['f4e', 'fa18'] },
  { id: 'superiority_stealth', label: 'Superioridad/Furtivo', ids: ['f16c', 'a10', 'typhoon', 'f22', 'sr71'] },
];

export function HangarUI({
  selectedId,
  activeMissionId,
  weather,
  muted,
  onSelect,
  onLaunch,
  onOpenMissions,
  onSetWeather,
  onToggleMute,
}: HangarUIProps) {
  const [dockOpen, setDockOpen] = useState(true);
  const [activeCategory, setActiveCategory] = useState<HangarCategory>('all');
  const spec = AIRCRAFT_SPECS[selectedId];
  const mission = MISSIONS_BY_ID[activeMissionId];
  const activeTab = CATEGORY_TABS.find((t) => t.id === activeCategory);
  const visibleAircraftIds = activeTab?.ids
    ? AIRCRAFT_ORDER.filter((id) => activeTab.ids!.includes(id))
    : AIRCRAFT_ORDER;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Minimal top-left brand & quiet drag hint (padded below platform Preview pill) */}
      <div className="flex items-start justify-between px-5 pt-14 sm:px-6 sm:pt-12">
        <div className="pointer-events-auto rounded-md border border-white/15 bg-[#0c131e]/82 px-3.5 py-2">
          <h1 className="font-display text-xl font-bold tracking-wide text-white sm:text-2xl">
            AeroVector 3D
          </h1>
          <p className="mt-0.5 text-[11px] text-slate-300">
            Hangar interactivo · Arrastra para rotar · Rueda para acercar
          </p>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
          <div className="flex items-center rounded-md border border-white/15 bg-[#0d141f]/88 p-0.5">
            {WEATHER_OPTIONS.map((opt) => {
              const active = weather === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSetWeather(opt.id)}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active ? 'bg-sky-500 text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.id === 'day' && <Sun className="h-3 w-3" />}
                  {opt.id === 'sunset' && <Sunrise className="h-3 w-3" />}
                  {opt.id === 'night' && <Moon className="h-3 w-3" />}
                  {opt.id === 'overcast' && <Cloud className="h-3 w-3" />}
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            className="inline-flex items-center gap-2 rounded-md border border-white/15 bg-[#0d141f]/85 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-[#162133] whitespace-nowrap shrink-0 cursor-pointer"
            title={muted ? 'Activar audio' : 'Silenciar audio'}
          >
            {muted ? (
              <span key="muted-state" className="inline-flex items-center gap-2">
                <VolumeX className="h-4 w-4 text-slate-400" />
                <span>Silencio</span>
              </span>
            ) : (
              <span key="audio-state" className="inline-flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-sky-400" />
                <span>Audio</span>
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Unified Collapsible Bottom Dock — Zero viewport center occlusion */}
      <div className="flex flex-col items-center px-3 pb-4 sm:px-6 sm:pb-5">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="pointer-events-auto mb-1 inline-flex items-center gap-1.5 rounded-t-md border border-b-0 border-white/15 bg-[#0d141f]/90 px-3.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:text-white whitespace-nowrap cursor-pointer"
        >
          {dockOpen ? (
            <span key="hide-dock" className="inline-flex items-center gap-1.5">
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Ocultar hangar</span>
            </span>
          ) : (
            <span key="show-dock" className="inline-flex items-center gap-1.5">
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Mostrar aeronaves</span>
            </span>
          )}
        </button>

        {dockOpen && (
          <div className="pointer-events-auto w-full max-w-[980px] rounded-lg border border-white/15 bg-[#0c131e]/92 p-4 shadow-2xl">
            {/* Active aircraft summary row */}
            <div className="flex flex-col gap-3 border-b border-white/10 pb-3 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                  <h2 className="font-display text-xl font-bold tracking-wide text-white">
                    {spec.name}
                  </h2>
                  <span className="text-xs text-slate-400">
                    {spec.role} · {spec.spawnLabel} · {spec.cruiseMachNote}
                  </span>
                </div>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-300/90">
                  {spec.description}
                </p>
              </div>

              {/* Compact stat gauges */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4 md:w-[320px] md:grid-cols-2 shrink-0">
                <StatBar label="Velocidad" value={spec.stats.speed} color={spec.accentColor} />
                <StatBar label="Agilidad" value={spec.stats.agility} color={spec.accentColor} />
                <StatBar label="Resistencia" value={spec.stats.armor} color={spec.accentColor} />
                <StatBar label="Armamento" value={spec.stats.firepower} color={spec.accentColor} />
              </div>

              {/* Primary actions */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onOpenMissions}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-sky-400/40 bg-[#122033] px-3.5 py-2.5 font-display text-xs font-bold tracking-wider text-sky-200 transition-colors hover:bg-[#1a2e4a] whitespace-nowrap md:flex-none cursor-pointer"
                  title={`Misión actual: ${mission.title}`}
                >
                  <Compass className="h-4 w-4 text-sky-400" />
                  <span>{activeMissionId === 'free' ? 'Misiones' : mission.title}</span>
                </button>
                <button
                  type="button"
                  onClick={onLaunch}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-md bg-sky-500 px-5 py-2.5 font-display text-sm font-bold tracking-wider text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap md:flex-none cursor-pointer"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Despegar</span>
                </button>
              </div>
            </div>

            {/* Category filter tabs */}
            <div className="no-scrollbar mt-3 flex items-center gap-1.5 overflow-x-auto pb-1">
              {CATEGORY_TABS.map((tab) => {
                const count = tab.ids ? tab.ids.length : AIRCRAFT_ORDER.length;
                const active = activeCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveCategory(tab.id)}
                    className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'border-sky-400/75 bg-sky-500/20 text-sky-200'
                        : 'border-white/10 bg-[#101826]/80 text-slate-400 hover:border-white/25 hover:text-slate-200'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="ml-1.5 font-mono-hud text-[10px] opacity-75">{count}</span>
                  </button>
                );
              })}
            </div>

            {/* 12 aircraft selector strip */}
            <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-0.5">
              {visibleAircraftIds.map((id) => {
                const a = AIRCRAFT_SPECS[id];
                const active = id === selectedId;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelect(id)}
                    className={`flex min-w-[144px] flex-1 flex-col items-start rounded-md border px-3 py-2 text-left transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'border-sky-400/80 bg-[#17263a] text-white'
                        : 'border-white/10 bg-[#111927]/80 text-slate-300 hover:border-white/25 hover:bg-[#162030]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="font-display text-sm font-semibold tracking-wide">
                        {a.shortName}
                      </span>
                      <span className="font-mono-hud text-[11px] text-slate-400">
                        {a.cruiseMachNote}
                      </span>
                    </div>
                    <span className="mt-0.5 text-[11px] text-slate-400 truncate max-w-full">
                      {a.role}
                    </span>
                    <span className="mt-1 font-mono-hud text-[10px] text-slate-400/85">
                      {a.spawnLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StatBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center justify-between text-[10px] text-slate-400">
        <span>{label}</span>
        <span className="font-mono-hud text-slate-200">{value}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
        <div
          className="h-full transition-all duration-200"
          style={{ width: `${value}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}
