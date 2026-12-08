# Writing a shape

A shape is the body of a GLSL function `float shape(vec3 p)` that returns the
signed distance from `p` to the surface: negative inside, positive outside,
in object space (y up, the camera sees +z).

An optional `accent` body, `float accent(vec3 p)`, returns 1.0 where the
part takes the accent colour and 0.0 elsewhere. It is evaluated at the
surface point in the same object space.

## Framing

- Keep the whole figure inside a sphere of radius about 1.2 at the origin.
  The renderer marches only inside radius 1.7; anything beyond is clipped.
- Centre it: balance the silhouette around y = 0.

## Helpers (from `HELPERS` in shapes.js)

`sdSphere, sdBox, sdRoundBox, sdTorus, sdCapsule, sdCylinder, sdCone,
sdPyramid, sdOctahedron`, 2D `sdHeart2, sdStar5` with `extrude(d2, z, h)`
and `pillow(d2, z, h)`, `smin / smax`, `rot2(a)` (mat2), `vnoise / fbm`,
`dot2`.

Combine with `min` (union), `max` (intersection), `max(a, -b)` (subtract),
`smin(a, b, k)` for a soft join.

## What prints well

- **Round forms** with a clear light side and shadow side: the dots grade
  smoothly across them. Spheres, apples, vases, bottles, domes.
- **Relief the light catches**: craters, ridges, a rim, a handle. They show
  as small clusters of dark dots on the lit side.
- **One part worth the accent**: a ring, a band, a cap, a stem. Accent a
  part, not the whole figure.

## Accent examples

```glsl
// everything outside the planet body (the ring)
return step(0.03, sdSphere(p, 0.62));
// above a height (snow)
return step(0.16, p.y);
// noise patches (continents)
return step(0.5, fbm(p * 1.2 + 3.1));
```

## Mistakes

- **Overestimating distance.** Warps (twist, noise, a varying radius)
  stretch space; multiply the result by 0.5 to 0.8, or the raymarcher steps
  through the surface and the dots speckle.
- **Thin parts.** Anything thinner than one cell prints as a broken line of
  dots or not at all. Thicken it.

## Testing

```js
mount(el, {
  formula: `return sdTorus(p, 0.7, 0.25);`,
  accentFormula: `return step(0.0, p.y);`
});
```

When it reads at 390 wide, add it to `SHAPES` with a name, `accent` and an
optional `motion`, and synonyms in `SYNONYMS`.
