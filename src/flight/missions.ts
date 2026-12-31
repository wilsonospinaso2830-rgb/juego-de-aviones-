import type { MissionDefinition, MissionId } from '../types';

export const MISSION_LIST: MissionDefinition[] = [
  {
    id: 'free',
    title: 'Vuelo libre',
    subtitle: 'Práctica de despegue y aterrizaje',
    objective: 'Enciende motores, despega limpiamente y completa un aterrizaje suave en cualquier pista o cubierta.',
    recommendedLabel: 'Cualquier aeronave',
    recommendedAircraft: ['cessna', 'b737', 'b777', 'p51d', 'c130', 'f4e', 'fa18', 'f16c', 'a10', 'typhoon', 'f22', 'sr71'],
    defaultAircraft: 'cessna',
    difficulty: 'Fácil',
    accent: '#38bdf8',
  },
  {
    id: 'commercial_route',
    title: 'Ruta comercial',
    subtitle: 'Touch-and-go entre pistas',
    objective: 'Aterriza o realiza touch-and-go en Aeropuerto Civil Costa Sur y en Aeródromo Loma Verde.',
    recommendedLabel: 'B777-300ER, B737-800, C-130 o Cessna 172',
    recommendedAircraft: ['b777', 'b737', 'c130', 'cessna'],
    defaultAircraft: 'b737',
    difficulty: 'Media',
    accent: '#2563eb',
  },
  {
    id: 'canyon_run',
    title: 'Paso por cañón',
    subtitle: 'Valle entre montañas',
    objective: 'Atraviesa las 5 puertas aéreas volando bajo entre las cordilleras escarpadas del noroeste.',
    recommendedLabel: 'F-16C, Typhoon, F-22 o P-51D',
    recommendedAircraft: ['f16c', 'typhoon', 'f22', 'fa18', 'p51d', 'f4e', 'a10'],
    defaultAircraft: 'f16c',
    difficulty: 'Difícil',
    accent: '#f59e0b',
  },
  {
    id: 'air_combat',
    title: 'Combate aéreo',
    subtitle: 'Interceptación con cañón y misiles',
    objective: 'Localiza en radar y derriba 3 drones hostiles usando el cañón (F) o misiles guiados (R).',
    recommendedLabel: 'F-22, Typhoon, F-16C, F/A-18C, A-10C o F-4E',
    recommendedAircraft: ['f22', 'typhoon', 'f16c', 'fa18', 'a10', 'f4e', 'p51d'],
    defaultAircraft: 'f16c',
    difficulty: 'Difícil',
    accent: '#ef4444',
  },
  {
    id: 'carrier_ops',
    title: 'Operaciones navales',
    subtitle: 'Despegue y apontaje en CVN-77',
    objective: 'Despega desde la cubierta del portaaviones, cruza el punto de retorno y aponta sobre los cables.',
    recommendedLabel: 'F-4E Phantom II o F/A-18C Hornet',
    recommendedAircraft: ['f4e', 'fa18'],
    defaultAircraft: 'f4e',
    difficulty: 'Difícil',
    accent: '#f97316',
  },
  {
    id: 'mach_run',
    title: 'Carrera Mach 2–3',
    subtitle: 'Vuelo supersónico a gran altitud',
    objective: 'Asciende sobre 9.000 m (29.500 ft) y supera Mach 2.5 con posquemadores activos.',
    recommendedLabel: 'SR-71 Blackbird, F-22 Raptor o Typhoon',
    recommendedAircraft: ['sr71', 'f22', 'typhoon'],
    defaultAircraft: 'sr71',
    difficulty: 'Media',
    accent: '#8b5cf6',
  },
];

export const MISSIONS_BY_ID: Record<MissionId, MissionDefinition> = Object.fromEntries(
  MISSION_LIST.map((m) => [m.id, m]),
) as Record<MissionId, MissionDefinition>;

/** 5 canyon checkpoints threading cleanly through the twin NW mountain ridges */
export const CANYON_WAYPOINTS: Array<[number, number, number]> = [
  [-1200, 175, -1380],
  [-1420, 145, -1720],
  [-1610, 125, -2060],
  [-1760, 138, -2420],
  [-1900, 185, -2780],
];

/** Return circuit waypoint for CVN-77 carrier ops */
export const CARRIER_CIRCUIT_POINT: [number, number, number] = [-300, 320, -3550];
