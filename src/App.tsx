/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { FlightHUD } from './components/FlightHUD';
import { HangarUI } from './components/HangarUI';
import { MissionModal } from './components/MissionModal';
import { SimulatorEngine } from './sim/SimulatorEngine';
import type { AircraftId, FlightHudData, MissionId, TouchInputState, WeatherMode } from './sim/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SimulatorEngine | null>(null);
  const [hud, setHud] = useState<FlightHudData | null>(null);
  const [missionsOpen, setMissionsOpen] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let active = true;
    const engine = new SimulatorEngine(container, (data) => {
      if (active) {
        setHud(data);
      }
    });
    engineRef.current = engine;

    return () => {
      active = false;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleSelectAircraft = useCallback((id: AircraftId) => {
    engineRef.current?.selectAircraft(id);
  }, []);

  const handleLaunch = useCallback(() => {
    setMissionsOpen(false);
    engineRef.current?.startFlight();
  }, []);

  const handleReturnHangar = useCallback(() => {
    setMissionsOpen(false);
    engineRef.current?.enterHangar();
  }, []);

  const handleRespawn = useCallback(() => {
    engineRef.current?.spawnAtAssignedSite();
  }, []);

  const handleOpenMissions = useCallback(() => {
    setMissionsOpen(true);
  }, []);

  const handleCloseMissions = useCallback(() => {
    setMissionsOpen(false);
  }, []);

  const handleSelectMission = useCallback((id: MissionId, autoSelectAircraft: boolean) => {
    setMissionsOpen(false);
    engineRef.current?.startMission(id, autoSelectAircraft);
  }, []);

  const handleStartEngine = useCallback(() => {
    engineRef.current?.startEngineSequence();
  }, []);

  const handleQuickStart = useCallback(() => {
    engineRef.current?.quickStartEngine();
  }, []);

  const handleToggleBrake = useCallback(() => {
    engineRef.current?.toggleParkingBrake();
  }, []);

  const handleToggleCamera = useCallback(() => {
    engineRef.current?.toggleCameraMode();
  }, []);

  const handleToggleGear = useCallback(() => {
    engineRef.current?.toggleGear();
  }, []);

  const handleToggleFlaps = useCallback(() => {
    engineRef.current?.toggleFlaps();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleFireMissile = useCallback(() => {
    engineRef.current?.fireMissileCommand();
  }, []);

  const handleTouchChange = useCallback((patch: Partial<TouchInputState>) => {
    engineRef.current?.setTouchInput(patch);
  }, []);

  const handleToggleInstructor = useCallback(() => {
    engineRef.current?.toggleInstructor();
  }, []);

  const handleToggleFreeLook = useCallback(() => {
    engineRef.current?.toggleFreeLook();
  }, []);

  const handleSetTouchMode = useCallback((mode: 'joy' | 'aim') => {
    engineRef.current?.setTouchControlMode(mode);
  }, []);

  const handleSetWeather = useCallback((mode: WeatherMode) => {
    engineRef.current?.setWeather(mode);
  }, []);

  const handleToggleTailhook = useCallback(() => {
    engineRef.current?.toggleTailhook();
  }, []);

  return (
    <div
      translate="no"
      className="notranslate relative h-screen w-screen overflow-hidden bg-[#0b1119]"
    >
      {/* Dedicated isolated WebGL canvas container */}
      <div ref={mountRef} className="h-full w-full" />

      {/* UI Overlays decoupled from canvas lifecycle */}
      {hud && hud.phase === 'hangar' ? (
        <HangarUI
          key="hangar-ui"
          selectedId={hud.aircraftId}
          activeMissionId={hud.activeMissionId}
          weather={hud.weather}
          muted={hud.muted}
          onSelect={handleSelectAircraft}
          onLaunch={handleLaunch}
          onOpenMissions={handleOpenMissions}
          onSetWeather={handleSetWeather}
          onToggleMute={handleToggleMute}
        />
      ) : null}

      {hud && hud.phase === 'flight' ? (
        <FlightHUD
          key="flight-hud"
          hud={hud}
          onReturnHangar={handleReturnHangar}
          onRespawn={handleRespawn}
          onOpenMissions={handleOpenMissions}
          onStartEngine={handleStartEngine}
          onQuickStart={handleQuickStart}
          onToggleBrake={handleToggleBrake}
          onToggleCamera={handleToggleCamera}
          onToggleGear={handleToggleGear}
          onToggleFlaps={handleToggleFlaps}
          onToggleMute={handleToggleMute}
          onFireMissile={handleFireMissile}
          onTouchChange={handleTouchChange}
          onToggleInstructor={handleToggleInstructor}
          onToggleFreeLook={handleToggleFreeLook}
          onSetTouchMode={handleSetTouchMode}
          onSetWeather={handleSetWeather}
          onToggleTailhook={handleToggleTailhook}
        />
      ) : null}

      {missionsOpen && hud ? (
        <MissionModal
          key="mission-modal"
          activeMissionId={hud.activeMissionId}
          selectedAircraftId={hud.aircraftId}
          onClose={handleCloseMissions}
          onSelectMission={handleSelectMission}
        />
      ) : null}
    </div>
  );
}
