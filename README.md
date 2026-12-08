# halftone-3d

A skill for Claude Code that puts a 3D figure printed in halftone dots on a web page.
Type a word or an object (a planet, the globe, a rocket, an apple, your name) and get a figure
that is lit like a photo and printed as round dots, like a newspaper. The dot screen stays still
while the figure turns, so the dots swell and shrink across it. Figures print in and morph into
each other.

![halftone-3d: Saturn, the globe, a rocket and a name, printed in dots](media/demo.gif)

**[Try the live demo](https://mariiateslia.github.io/halftone-3d/)**: type any word, drag to turn.

## Install the skill

```bash
git clone https://github.com/mariiateslia/halftone-3d ~/.claude/skills/halftone-3d
```

Then, in any project in Claude Code:

```
/halftone-3d a globe in the hero
```

or just ask for "a 3D figure made of dots" on a page. Claude reads the page's colours, picks the
shape, installs the engine, and checks the result with screenshots at desktop and phone widths
before handing it over.

## Use the engine without the skill

Two plain ES modules, no dependencies: copy `engine/` into your project.

```html
<div id="figure" style="width: 100%; height: 520px"></div>
<script type="module">
  import { mount } from './engine/halftone3d.js';
  const fig = mount(document.getElementById('figure'), {
    shape: 'saturn',
    ground: '#f2eee6',   // your page background
    accent: '#e0522b'    // printed on the ring
  });
  // fig.set('globe') morphs to a new shape or word
</script>
```

React and Next.js: [`reference/HalftoneFigure.tsx`](reference/HalftoneFigure.tsx).
Options, shapes and writing your own: [`reference/`](reference/).

![The shape library](media/shapes.png)

## Shapes

sphere, globe, moon, saturn, torus, cube, pyramid, diamond, heart, star, atom, mountain, hills,
vase, cup, apple, rocket, tree, twist, blob, capsule, cylinder, cone, plus synonyms. Any other
word is set in 3D letters. New shapes are short GLSL distance functions; the skill teaches Claude
to write them.

## Notes

- WebGL2, transparent canvas, resizes with its box, turns on drag and touch.
- Under `prefers-reduced-motion` it prints one still frame.
- Inspired by Raha's `glyph-3d` skill; written from scratch. See [NOTICE.md](NOTICE.md).

MIT License.
