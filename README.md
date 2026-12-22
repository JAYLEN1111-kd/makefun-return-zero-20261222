# 退件零号台 Return Desk Zero — one parcel, one track, sent back

[![make.fun](https://make.fun/badge/best-escape-room-game-20261221-1600.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)
[![rank](https://make.fun/badge/best-escape-room-game-20261221-1600/JAYLEN1111-kd/makefun-return-zero-20261222/rank.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)
[![reward](https://make.fun/badge/best-escape-room-game-20261221-1600/JAYLEN1111-kd/makefun-return-zero-20261222/reward.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600?utm_source=github&utm_medium=readme&utm_campaign=best-escape-room-game-20261221-1600)

A single-room escape game in a cream-enamel returns workshop, fixed three-quarter view.
One parcel, one cobalt track, one orange diverter — the only way out is to send the
parcel back along the same track it came in on.

## The chain (deduction first, clues all in the room)
1. **Calibrate the empty scale** — it reads 0.6 kg with nothing on it.
2. **Weigh the parcel** — label says 2.0 kg, actual 3.7 kg: a mislabeled wrong item.
3. **Identify it among three candidate records** — date, status, label weight,
   logged weight and whether the scale was calibrated when logged. Only one
   record survives the evidence (an uncalibrated log must be corrected by the
   0.6 kg drift). Choosing issues an authorization slip; a wrong slip is
   refused by the stamp box and must be voided (X, local reset) before retrying.
4. **Void the old label** — the stamp box only opens for the correct slip.
5. **Flip the orange diverter** so the cobalt track runs in reverse.
6. **Emboss a receipt** — four columns of punched holes.
7. **Key the hole code** (rows top-to-bottom, left-to-right) to unlock the lever.
8. **Pull the lever yourself** — the parcel rides the same track backwards,
   but the door stays shut: the night ledger still shows 1 pending.
9. **Seal the record** in the ledger — pending 1 → 0, accounts zeroed,
   only then does the maintenance door open.

## Features (round 2)
- Operate the machine, not numbered answers: calibration knob, stamp press,
  diverter wheel that bounces back when the label is still valid, embosser that
  ejects blank receipts until the track reverses, lever you drag down yourself
- Every rule readable in the room: waybill, duty log, warning sign, door plate
  (click to read); inventory tray items are readable too
- Opening beat (parcel slides in, door locks), ending ride (parcel returns along
  the same track, door slides open, 已返送 stamp)
- Three-level hints (H) that point at in-room clues first; error recovery with
  specific mechanical feedback, nothing soft-locks, spam-safe
- Mouse/touch + full keyboard: Tab/arrows cycle parts, Enter operates, 1–7
  shortcuts, H hints, M mute, V reduced motion, R restart; volume slider in HUD
- Reduced-motion mode (respects prefers-reduced-motion), narrow-screen letterbox
- Layered lamp light, wear/bolts/rollers/papers, procedural WebAudio per machine
- True 3D room (round 3): original Blender geometry (`blender_scene.py` ->
  `models/return-zero.blend` + 10 `.glb`), vendored Three.js
  (`game/vendor/three-gltf.min.js`, kit-allowed), real camera/lights/shadows,
  diverter wheel / lever / door / stamp / needle / parcel all move on pivots;
  2D canvas fallback if WebGL is unavailable
- Static files, no network; deterministic hand-in via `main.ts` + vendored library

## Play / build
Open `game/index.html` in a desktop browser, or `node serve.ts` then localhost:8080.
Hand-in check: `MAKEFUN_OUTPUT_DIR=out node main.ts` writes `out/dossier.json`.
Screenshots in `screenshots/` are real renders (`?shot=start|mid|end`).
