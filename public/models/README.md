# AeroVector 3D aircraft models

Place optional GLB models in this directory. The application loads them from
`/models/<filename>` and keeps the procedural aircraft visible if a file is
missing or cannot be decoded.

Expected filenames:

- `cessna-172.glb` — Cessna 172 Skyhawk (8.3 m long, 11.0 m span)
- `boeing-737.glb` — Boeing 737-800 (39.5 m long, 35.8 m span)
- `boeing-777.glb` — Boeing 777-300ER (73.9 m long, 64.8 m span)
- `c130-hercules.glb` — C-130 Hercules (29.8 m long, 40.4 m span)
- `p51d-mustang.glb` — P-51D Mustang (9.8 m long, 11.3 m span)
- `f16c-falcon.glb` — F-16C Fighting Falcon (15.0 m long, 9.96 m span)
- `f4e-phantom.glb` — F-4E Phantom II (19.2 m long, 11.7 m span)
- `fa18c-hornet.glb` — F/A-18C Hornet (17.1 m long, 12.3 m span)
- `a10-thunderbolt.glb` — A-10 Thunderbolt II (16.2 m long, 17.5 m span)
- `eurofighter-typhoon.glb` — Eurofighter Typhoon (15.9 m long, 10.95 m span)
- `f22-raptor.glb` — F-22 Raptor (18.9 m long, 13.6 m span)
- `sr71-blackbird.glb` — SR-71 Blackbird (32.7 m long, 16.9 m span)

Models are automatically fitted to their catalog dimensions, centered on the
ground plane, and oriented nose-forward along `-Z`. By default the loader
assumes a `-Z` nose for files whose longitudinal axis is already along Z, and
infers X-vs-Z alignment from the aircraft dimensions. Set `modelForwardAxis`
on an aircraft catalog entry when an asset uses a different forward axis.
Draco-compressed assets can enable the optional decoder by setting
`dracoDecoderPath` in the loader configuration to a deployed decoder directory.

Named nodes such as `propeller`, `gear`, `canopy`, `afterburner`, `aileron`,
`rudder`, and `elevator` are connected to the existing animation controls when
present.
