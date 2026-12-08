# Looks

## Dots

- `cell` (9 CSS px): the distance between dot centres on a hexagonal screen.
  7 to 11 for a hero, 5 to 7 for a word or a small card. Larger cells read
  as bold print, smaller ones as a photo.
- `dot` (1): dot size. At 1 the darkest dots just touch and close into a
  solid; 0.8 keeps every dot separate.
- `angle` (0): the screen's angle in degrees. Print uses 15 or 45; 0 reads as
  a clean digital grid.
- Even fully lit cells keep a fleck of ink, so the silhouette never vanishes.

## Tone

- The figure is lit by a key light from the upper left with soft shadows, a
  falloff so flat faces get a gradient, and a faint rim.
- `contrast` (0.8): the tone curve. Below 1 opens the shadows (more small
  dots, airier); above 1 deepens them (bolder, more poster).
- On a light page the dots are the shadow; on a dark page they are the light.

## Colour

- `ink`: leave null for near black on light pages, warm white on dark, or
  set the page's text colour.
- `accent`: the page's accent, or null for monochrome. It is printed on the
  shape's accent part only (Saturn's ring, the globe's continents, the
  mountain's snow, the rocket's fins, the apple's stem, the atom's nucleus,
  the tree's trunk), always as a mid tone so it reads in light and shadow.
- `ground` is not drawn; it picks the ink. Set it to the page background.

## Motion

- `spin` (default for objects) at `speed: 0.3` rad/s. The screen stays still
  while the figure turns, so dots swell and shrink over the surface: this is
  the effect, keep it slow.
- `sway` (default for words): a slow swing so the word stays readable.
- `still`: no motion, still turns on drag.
- `drawIn` (1.6 s): dots print in from the centre out. 0 to show at once.
- `morph` (1.2 s): `set(...)` blends one shape into the next.
- `tilt`: how far the camera looks down (0.3 rad; words use 0.08).
