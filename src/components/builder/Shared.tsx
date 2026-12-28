import { RESUME_TEMPLATE_OPTIONS, type ResumeTemplate } from '@/lib/resume-templates';
import { basic, type Draw } from '@/lib/builder-model';

const paths = {
  right: 'M4 12h16m-7-7 7 7-7 7',
  left: 'M20 12H4m7 7-7-7 7-7',
  up: 'M5 19 19 5M6 5h13v13',
  down: 'm5 9 7 7 7-7',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  doc: 'M5 2h9l5 5v15H5zM14 2v6h5M8 12h8M8 16h6',
  check: 'm4 12 5 5L20 5',
  plus: 'M12 4v16M4 12h16',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  x: 'M5 5l14 14M19 5 5 19',
  pencil: 'm4 16 12-12q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM14 6l4 4',
  undo: 'M4 10h11a6 6 0 0 1 0 12h-3M9 5l-5 5 5 5',
  cloud: 'M8 19H6a5 5 0 0 1-1-10 7 7 0 0 1 14 1 4.5 4.5 0 0 1-1 9h-2M12 21V11m-3 3 3-3 3 3',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  menu: 'M3 6h18M3 12h18M3 18h18',
  case: 'M3 7h18v14H3zM8 7V3h8v4M3 12q9 4 18 0M12 13v3',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 1 1 16 0',
  school: 'm2 9 10-5 10 5-10 5zM6 12v5q6 5 12 0v-5M22 9v7',
  skills: 'm12 2 2.5 6.5L22 9l-6 5 2 7-6-4-6 4 2-7-6-5 7.5-.5z',
  mail: 'M3 5h18v14H3zM3 6l9 7 9-7',
  folder: 'M2 5h7l2 3h11v12H2z',
  spark: 'M10 4Q10 13 2 13Q10 13 10 22Q10 13 18 13Q10 13 10 4M19 2v6m-3-3h6',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
};
export type SymbolName = keyof typeof paths;
export function Icon({ name }: { name: SymbolName }) {
  return (
    <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
      <path strokeWidth={name === 'more' ? 4 : 1.8} d={paths[name]} />
    </svg>
  );
}
export const templateName = (k: ResumeTemplate) =>
  basic.includes(k) ? k[0].toUpperCase() + k.slice(1) : RESUME_TEMPLATE_OPTIONS.find((t) => t.key === k)?.name;
export function Sample({ theme }: { theme: ResumeTemplate | 'application' | 'portfolio' }) {
  return (
    <div className={'excerpt ' + theme}>
      <strong>Nora Bennett</strong>
      <b>Product Designer</b>
      <span>nora@example.org</span>
      <h4>Work experience</h4>
      <div>
        <b>Product Designer</b> · Harbor Studio
      </div>
      <div>• Designed a checkout flow in Figma.</div>
      <div>• Created Excel forecasts for seasonal demand.</div>
    </div>
  );
}
export function Paper({ pages }: { pages: Draw[][] }) {
  return (
    <>
      {pages.map((page, i) => (
        <svg
          key={i}
          className="paper"
          viewBox="0 0 612 792"
          role="img"
          aria-label={'Resume page ' + (i + 1)}
          fontFamily="Arial, sans-serif"
        >
          {page.map(({ x, y, width, height, size, fill, bold, text, serif, path, stroke, length }, j) =>
            path ? (
              <path key={j} d={path} fill={stroke ? 'none' : fill} stroke={stroke ? fill : 'none'} strokeWidth={0.65} />
            ) : width ? (
              <rect key={j} x={x} y={792 - y - (height || 0)} width={width} height={height} fill={fill} />
            ) : (
              <text
                key={j}
                fontFamily={serif ? '"Times New Roman",serif' : undefined}
                textLength={length}
                lengthAdjust={length ? 'spacingAndGlyphs' : undefined}
                x={x}
                y={792 - y}
                fill={fill}
                fontSize={size}
                fontWeight={bold ? 700 : 400}
              >
                {text}
              </text>
            ),
          )}
        </svg>
      ))}
    </>
  );
}
