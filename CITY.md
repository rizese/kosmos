# The city and the sky

What the world behind the dashboard should look like, and how it is built. The code is in
`dashboard/index.html`: search for `the glass city` and for `low orbit`. `CAMERA.md` covers how the camera moves.

## Look

- **A utopia.** Clean, bright, optimistic. Think Frutiger Aero glass, not grime. Sci-fi references are
  *The Fifth Element*'s New York (towers far taller than today's, stacked levels, streams of flying traffic) and
  Coruscant (layered spires, landing decks, antenna crowns), rendered in daylight.
- **Palette:** whites, glass blues and cyans, mint, peach accents, and leaf greens for gardens. Space keeps the same
  family: lavender to violet (`vec3(.5, .46, .95)` → `vec3(.3, .25, .72)`), never black. A cyan glow hugs the planet's
  limb.
- **No lazy boxes.** Every tower is one of the archetypes below. Each has a recognisable silhouette, a reason to
  exist, and detail at the scale you fly past it.

## Tower archetypes (`TOWERS`)

Each archetype draws itself at its own height and girth around its base. All are modelled on buildings finished or
started in the last two decades:

| Key | Modelled on | What makes it read |
|---|---|---|
| `twist` | Cayan Tower (Dubai), Shanghai Tower | floor plates turning 60–100° up the height |
| `shard` | The Shard (London) | glass blades leaning together, splintered top |
| `gherkin` | 30 St Mary Axe (London) | glass bullet in a white diagrid of helices |
| `burj` | Burj Khalifa (Dubai) | three wings stepping back in a spiral, needle spire, garden setbacks |
| `jenga` | 56 Leonard (NYC) | stacked glass houses nudged off each other, balcony slabs |
| `pencil` | 432 Park, Steinway Tower (NYC) | super-slender, banded, feathered crown |
| `freedom` | One World Trade Center (NYC) | a square turning 45° as it rises: eight triangular faces |
| `cocoon` | Mode Gakuen Cocoon Tower (Tokyo) | glass egg in a white lattice |
| `edge` | 30 Hudson Yards (NYC) | slanted crown, triangular sky deck jutting out |
| `spring` | CapitaSpring (Singapore) | white fins, opened halfway up for a jungle sky garden |
| `walkie` | 20 Fenchurch Street (London) | widening as it rises, garden dome on top |
| `arcology` | Coruscant / Fifth Element | core ringed by smaller towers, landing decks, antenna crown |
| `sail` | Burj Al Arab (Dubai) | a white sail on its island |
| `halo` | Museum of the Future (Dubai) | a glass ring standing on a green hill |

The party tower at the centre keeps its rooftop (DJs, crowd, beams).

## Districts

- **Islands of towers.** Near districts are clusters of 5–9 towers on a round island: a sloping sandy shore, a lawn,
  trees and a cyan light ring. Far districts (900–1500 out) are denser and taller, from 230 to 530.
- **Sky bridges** join each tower to its nearest neighbour at one to three heights, as Pinnacle@Duxton and Marina Bay
  do. Each is a glass tube with a light strip underneath.
- **Ring districts** (about one in five near districts) are six slabs in a circle, joined all the way round at mid-height
  and at the top by decks with gardens on them, like Pinnacle@Duxton.
- **Flying traffic.** Five elliptical lanes at different heights (70–180), each with 70 craft streaming both ways and
  a dotted line of lane lights.

## Rules that keep the ride clean

- **Clearance.** Nothing may stand in the flight lane or a traffic lane unless it stays well below it: see `clear()`
  for towers and `open()` for bridges. The camera and the traffic fly through gaps, never through glass.
- **Islands sit low** (tops at about 3.6), so the camera's lowest stretch (y 10–14) clears them.
- **Planets stay high.** In orbit no planet may sit in front of the planet below. Each one's lowest edge stays at
  least 17° above the limb from every point of the orbit loop. Check this after moving a planet.
- **The horizon is one clean curve.** The sea is a disc (`SEA`, radius 10,000) that follows the camera, so its
  fogged rim is the same circle in every direction. The sky draws the limb just above that rim
  (`limb = -y / hypot(y, SEA × 1.06)`), and fog turns the rim into the haze colour before the limb is reached. A
  square sea, or anything fogged that rises above the limb, shows as a bump on the horizon.
- **Islands and decks stay off the flight lane.** An island's shore stops 18 short of any low stretch of the camera's
  path, and sky bridges and decks keep 60 clear of it vertically. Otherwise the camera skims a lawn or a slab
  that fills the lower half of the frame.
- **No seams on spheres.** Patterns on planets and on the Milky Way use 3D noise (`NOISE3`) of the surface position.
  A 2D lookup by angle leaves a visible seam where the angle wraps from π to -π.
- **Real spacecraft.** The satellites are NASA's ISS, Mir and TDRS, plus satellites from NASA's Satellite Kit,
  and the ships are Space Shuttles. `tools/bake.mjs` builds them; see `tools/README.md`. Comets are soft ribbons
  turned to face the camera, never solid cones.
- **Cheap to draw.** Every tower part lands in one of four buckets (glass, white structure, gardens, lights), and
  each bucket is fused into one mesh. Glass gets its storey lines and mullions from world position in the shader,
  so towers of any size share one storey height. The whole city is about four draw calls, plus one for the cars.

## Adding an archetype

1. Add a function to `TOWERS`: `(tall, wide)` → `put(bucket, shape, colour, matrix)` calls around the base.
   Use `beacon(y)` for the light on top.
2. Add its footprint factor to `FOOT` (how far it spreads, as a multiple of `wide`).
3. Add it to the height rolls in `ROLL`.
4. Fly the loop and look at it from the ride, not just from above.
