type IconShape = { tag: 'path' | 'rect' | 'circle'; attrs: Record<string, string | number> };

export interface IconDef {
  viewBox: string;
  strokeWidth: number;
  shapes: IconShape[];
}

const path = (d: string): IconShape => ({ tag: 'path', attrs: { d } });

// Action and page glyphs are drawn on a 24-unit grid; the menu glyphs
// (chevron, check, logout) on a 16-unit one with their own stroke widths.
// Every icon is stroked in `currentColor`, round caps and joins.
export const ICONS = {
  home: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [path('M4 10.5 12 4l8 6.5V20H4v-9.5Z'), path('M10 20v-5h4v5')],
  },
  plus: { viewBox: '0 0 24 24', strokeWidth: 1.75, shapes: [path('M12 5v14'), path('M5 12h14')] },
  edit: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [path('M4 20h4L20 8l-4-4L4 16v4Z'), path('M13.5 6.5l4 4')],
  },
  archive: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [
      { tag: 'rect', attrs: { x: 3, y: 4, width: 18, height: 4, rx: 1 } },
      path('M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8'),
      path('M10 13h4'),
    ],
  },
  trash: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [
      path('M4 7h16'),
      path('M9 7V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3'),
      path('M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12'),
      path('M10 11v6'),
      path('M14 11v6'),
    ],
  },
  view: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [
      path('M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z'),
      { tag: 'circle', attrs: { cx: 12, cy: 12, r: 3 } },
    ],
  },
  hide: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [
      path('M3 3l18 18'),
      path('M10.6 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.1 4.1'),
      path('M6.2 6.2A17.9 17.9 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 4.2-.9'),
      path('M9.5 9.7a3 3 0 0 0 4.2 4.2'),
    ],
  },
  search: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [{ tag: 'circle', attrs: { cx: 11, cy: 11, r: 7 } }, path('M21 21l-4.3-4.3')],
  },
  trendUp: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [path('M4 16l6-6 4 4 6-8'), path('M14 6h6v6')],
  },
  trendDown: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [path('M4 8l6 6 4-4 6 8'), path('M14 18h6v-6')],
  },
  card: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [
      { tag: 'rect', attrs: { x: 2.5, y: 5, width: 19, height: 14, rx: 2 } },
      path('M2.5 10h19'),
      path('M6 15h4'),
    ],
  },
  checkList: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [
      path('M3.5 6l1.5 1.5L8 4.5'),
      path('M3.5 13l1.5 1.5L8 11.5'),
      path('M12 6h8.5'),
      path('M12 13h8.5'),
      path('M4 20h16.5'),
    ],
  },
  cash: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [
      { tag: 'rect', attrs: { x: 2.5, y: 6, width: 19, height: 12, rx: 2 } },
      { tag: 'circle', attrs: { cx: 12, cy: 12, r: 2.5 } },
      path('M6 12h.01'),
      path('M18 12h.01'),
    ],
  },
  transfer: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [
      path('M4 8h15'),
      path('M15.5 4.5L19 8l-3.5 3.5'),
      path('M20 16H5'),
      path('M8.5 12.5L5 16l3.5 3.5'),
    ],
  },
  gauge: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [path('M4 18a9 9 0 1 1 16 0'), path('M12 14l4-5'), path('M12 14h.01')],
  },
  clock: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [{ tag: 'circle', attrs: { cx: 12, cy: 12, r: 9 } }, path('M12 7v5l3 2')],
  },
  close: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [path('M6 6l12 12'), path('M18 6L6 18')],
  },
  key: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [
      { tag: 'circle', attrs: { cx: 8, cy: 12, r: 4 } },
      path('M12 12h9'),
      path('M18 12v3'),
      path('M21 12v2.5'),
    ],
  },
  import: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [path('M12 4v11'), path('M7.5 10.5L12 15l4.5-4.5'), path('M4 19h16')],
  },
  arrowLeft: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [path('M19 12H5'), path('M11 6l-6 6 6 6')],
  },
  more: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [
      { tag: 'circle', attrs: { cx: 5, cy: 12, r: 1 } },
      { tag: 'circle', attrs: { cx: 12, cy: 12, r: 1 } },
      { tag: 'circle', attrs: { cx: 19, cy: 12, r: 1 } },
    ],
  },
  chevron: { viewBox: '0 0 16 16', strokeWidth: 1.7, shapes: [path('M4 6l4 4 4-4')] },
  check: { viewBox: '0 0 16 16', strokeWidth: 1.8, shapes: [path('M3 8.5l3.2 3.2L13 4.5')] },
  logout: {
    viewBox: '0 0 16 16',
    strokeWidth: 1.4,
    shapes: [
      path('M6 2H3a1 1 0 00-1 1v10a1 1 0 001 1h3'),
      path('M10.5 11L14 8l-3.5-3'),
      path('M14 8H6'),
    ],
  },
  // Lucide's github glyph (ISC licence, lucide.dev): GitHub's own mark is filled, not stroked.
  github: {
    viewBox: '0 0 24 24',
    strokeWidth: 1.75,
    shapes: [
      path(
        'M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4',
      ),
      path('M9 18c-4.51 2-5-2-7-2'),
    ],
  },
} satisfies Record<string, IconDef>;

export type IconName = keyof typeof ICONS;
