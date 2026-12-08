# Install

Copy `engine/halftone3d.js` and `engine/shapes.js` into the project, side by
side (for example `src/lib/halftone-3d/`). They are plain ES modules.

## Plain HTML

```html
<div id="figure" style="width: 100%; height: 520px"></div>
<script type="module">
  import { mount } from './halftone-3d/halftone3d.js';
  const fig = mount(document.getElementById('figure'), {
    shape: 'saturn',
    ground: '#f2eee6',
    accent: '#e0522b'
  });
  // later: fig.set('globe');  fig.update({ cell: 7 });  fig.destroy();
</script>
```

The box must have a size; the canvas fills it. The canvas is
`aria-hidden="true"`. If the figure carries meaning, give the box a role and
label instead: `role="img" aria-label="Saturn printed in halftone dots"`.

## React and Next.js

Use `HalftoneFigure.tsx` from this folder. In Next.js App Router it is a
client component (`'use client'` is at the top); import it from a server
component as is. It mounts on effect, so the canvas is never server
rendered.

```tsx
<HalftoneFigure shape="globe" accent="var(--accent)" ground="#f2eee6" style={{ height: 480 }} />
```

CSS variables work for colours: the component resolves them through the
page.

## API

`mount(element, options)` returns:

- `set(shape, formula?, accentFormula?)`: morph to a new shape or word.
- `update(options)`: change any option.
- `replay()`: print it in again.
- `render()`: draw one frame now (screenshots from hidden tabs).
- `destroy()`: stop and remove the canvas.
- `canvas`: the element.
