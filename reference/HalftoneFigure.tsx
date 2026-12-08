'use client';
// React / Next.js wrapper for halftone-3d. Copy engine/ next to it and fix the
// import path below.
import { useEffect, useRef, type CSSProperties } from 'react';
import { mount } from './halftone-3d/halftone3d.js';

type Props = {
  shape: string;
  style?: CSSProperties;
  className?: string;
  label?: string; // set when the figure carries meaning
  cell?: number;
  dot?: number;
  contrast?: number;
  angle?: number;
  ground?: string;
  ink?: string;
  accent?: string | null;
  motion?: 'spin' | 'sway' | 'still';
  drawIn?: number;
  formula?: string;
  accentFormula?: string;
};

const resolve = (el: HTMLElement, c?: string | null) => {
  if (!c || !c.startsWith('var(')) return c;
  const name = c.slice(4, -1).trim();
  return getComputedStyle(el).getPropertyValue(name).trim() || null;
};

export default function HalftoneFigure({ shape, style, className, label, formula, accentFormula, ...opts }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const fig = useRef<ReturnType<typeof mount> | null>(null);

  useEffect(() => {
    const el = ref.current!;
    fig.current = mount(el, {
      ...opts,
      shape,
      formula: formula ?? null,
      accentFormula: accentFormula ?? null,
      ground: resolve(el, opts.ground) ?? undefined,
      ink: resolve(el, opts.ink) ?? null,
      accent: resolve(el, opts.accent) ?? null
    });
    return () => { fig.current?.destroy(); fig.current = null; };
    // mount once; later changes go through set/update below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { fig.current?.set(shape, formula ?? null, accentFormula ?? null); }, [shape, formula, accentFormula]);
  useEffect(() => {
    const el = ref.current;
    if (!el || !fig.current) return;
    fig.current.update({ cell: opts.cell ?? 9, angle: opts.angle ?? 0, accent: resolve(el, opts.accent) ?? null });
  }, [opts.cell, opts.angle, opts.accent]);

  return (
    <div
      ref={ref}
      className={className}
      style={{ position: 'relative', width: '100%', minHeight: 320, ...style }}
      {...(label ? { role: 'img', 'aria-label': label } : {})}
    />
  );
}
