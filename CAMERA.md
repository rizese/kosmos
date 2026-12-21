# Camera on a track

The dashboard's 3D world is a ride. The camera never wanders and is never steered: it sits on a track
and is carried along it, the way a roller coaster car or a drone shot is. Everything below is what makes
that ride feel smooth and fun rather than mechanical. Keep these rules when adding or changing a track.
The code lives in `dashboard/index.html`, in the `world` block (search for `the journey`).

## 1. The track

- **A track is a centripetal Catmull-Rom spline** (`THREE.CatmullRomCurve3(points, closed, "centripetal")`).
  Centripetal never overshoots or makes cusps between control points, so you can place points by eye.
- **Read it by arc length** (`getPointAt` / `getTangentAt`, never `getPoint`). Control points are unevenly
  spaced; arc-length reads keep the speed even.
- **Loops are closed curves.** Transfers between loops are open curves, called bridges.
- **Keep scenery out of the lane.** The city is placed after sampling the route (`lane`), and anything
  within reach of the flight path is skipped. Anything big near the track must leave the camera room.

## 2. Joining tracks (bridges)

A cut or a kink breaks the feeling of being on rails. Every join must keep both position and direction
continuous (G1):

- A bridge **starts with two or three points sampled along the loop it leaves** (0, 40 and 80 units past
  the exit) and **ends with points sampled along the loop it joins** (80, 40 and 0 before the entry).
  The curve therefore leaves and arrives tangent to both loops.
- The middle is a cubic Hermite curve between those ends. Its tangents are the loops' unit tangents
  scaled by about 3000. Longer tangents give wider, lazier arcs; shorter ones give tight hooks.
- **Measure, don't eyeball.** Sample the curve every 10 units and check:
  - the **largest turn per 10 units** (the city loop's sharpest is about 33°; keep bridges under 5°);
  - the **steepest slope** (keep it under about 75°, since the bank math reads the horizontal heading and
    a near-vertical line makes it twitchy);
  - the **lowest point** (it must stay clear of the towers).

  Run this in the page console (`stage.world.curves` exposes `route`, `orbit`, `ascent` and `descent`):

  ```js
  const stats = (curve) => { let turn = 0, slope = 0, low = Infinity; const steps = Math.round(curve.getLength() / 10); let last = curve.getTangentAt(0);
    for (let i = 1; i <= steps; i++) { const t = curve.getTangentAt(i / steps); turn = Math.max(turn, last.angleTo(t) * 57.3); last = t; slope = Math.max(slope, Math.asin(Math.abs(t.y)) * 57.3); low = Math.min(low, curve.getPointAt(i / steps).y); }
    return { length: Math.round(curve.getLength()), turnPer10: turn.toFixed(1), slope: Math.round(slope), low: Math.round(low) }; };
  Object.fromEntries(Object.entries(stage.world.curves).map(([name, curve]) => [name, stats(curve)]));
  ```

## 3. The journey is a queue of legs

The camera does not know about loops or bridges. It follows a queue of **legs**. Each leg is
`{ curve, start, length, speed }`: a stretch of one curve, possibly several laps long. The camera has
one number, `travelled`, the distance into the first leg. When it passes the leg's end, the leg is
dropped and the next one is generated (`cycle()`).

- **Every look-ahead reads across leg joins** (`track(distance)`). The view, the bank and the guide all
  sample points *ahead on the actual path*, including the leg after this one. That is why a transition
  is seen coming and eased into rather than snapped at.
- Laps are counted by leg length (`5 + wrap(exit - entry)` laps' worth), so there is no lap counter
  to drift out of sync.
- Today's cycle: 5 laps of the city → climb behind the guide UFO → 5 orbits in space → dive home.

## 4. Speed is physics, not a constant

- Each leg has a **cruise speed** (city 105, climb 150, orbit 160, dive 170 units/s). The live cruise
  value **eases** toward the current leg's cruise (`x += (target - x) * min(1, step * k)`), so speed
  changes between legs over seconds, never at once.
- **Slope changes the target**: dives speed up (up to +45%) and climbs bleed speed (down to −25%), read
  from the tangent's `y`. This one line is most of what makes it feel like a craft and not a dolly.
- **FOV breathes with speed**: going faster than cruise widens the lens, and going slower narrows it.
  The lens is slightly wider in space for the sense of scale. Clamp it (56–86°).

## 5. Where it looks

- **Look ahead, not along the tangent.** The camera aims at the point 180 units ahead (≈1.7 s). The tangent
  is twitchy; a point ahead is calm and anticipates turns.
- **Sights pull the gaze.** Landmarks (the rooftop party, the big saucer, the globe, the bay) each have a
  reach and a pull. As the camera nears one, the aim leans toward it with a smoothstep weight, as if the
  pilot is looking. The guide UFO is a sight too, pulled in by how visible it is.
- **Orientation is smoothed with a frame-rate-independent slerp**:
  `heading.slerp(target, 1 - exp(-step * 3))`. The first frame copies the target exactly, so nothing
  swings in at load.

## 6. Banking

- Bank is the signed turn between the heading 180 units ahead and the heading from there to 400 units
  ahead, read horizontally (`first × next`). Multiply it ×1.5, clamp it to ±0.5 rad, and ease it.
- It leans *into* turns before they arrive, because it reads ahead. That is the roller-coaster feeling.

## 7. A guide to follow

Big transitions (city → space, space → city) are led by a **guide UFO**, so the change of scene has
a reason you can see:

- In the last stretch of a loop it fades in, **waiting** just past the bridge's start.
- As the camera nears, it **sets off** and stays about 150 units ahead. Its distance ahead is a *smooth max* of
  "where it waits" and "150 ahead", so it accelerates away instead of jumping:
  `softmax(a, b) = max(a, b) + 90 · log(1 + exp(−|a − b| / 90))`. Use the same formula across the
  loop→bridge join, so the guide's position stays continuous at that join.
- After arriving on the next loop it **peels off**: it accelerates ahead quadratically, climbs and fades out.

## 8. Time and motion hygiene

- `step` (the frame time) is clamped to 0.05 s, so a backgrounded tab never teleports the camera when it returns.
- **Integrate phases; never multiply time by a changing speed.** `phase += step * speed` lets a speed-up ease
  in. `time * speed` jumps when speed changes. The Scan gyroscope works this way: it is faster on hover and
  faster again while a scan is queued.
- Reduced motion freezes the ride at a fixed spot (`still`).
- After a resize, render once inside the resize handler. `setSize` clears the canvas, and an empty frame
  flashes.

## 9. Pacing budget

| Leg   | Length            | Cruise   | Time        |
|-------|-------------------|----------|-------------|
| City lap | ~4,000 | 105 | ~38 s (×5 ≈ 3 min) |
| Climb | ~3,000 | 150 (−25% uphill) | ~25 s |
| Orbit lap | ~6,700 | 160 | ~42 s (×5 ≈ 3.5 min) |
| Dive  | ~2,800 | 170 (+45% downhill) | ~12 s |

Something worth seeing should come past every 5–10 seconds. When a stretch is empty, add a sight or
move the track toward one; don't speed the camera up.

## Checklist for a new track

1. Place control points by eye and make a closed centripetal curve.
2. Pick the exit and entry points on existing loops and build the bridges with sampled ends and Hermite middles.
3. Measure turn, slope and clearance (§2).
4. Add a leg to `cycle()` with a cruise speed, and check the pacing budget (§9).
5. Add sights for its landmarks, and keep scenery out of its lane.
6. Fly it with `stage.world.warp(distance)` from the console, and watch the joins at full speed.
