import type { ReactNode } from 'react';
import { swatches } from '../../samples';
import type { ColourId } from '../../business/data';
import { productOf, type Shape } from './goods';

/** Drawn by us, one shape for each kind of clothes, so no picture of somebody else is needed. */
const shapes: Record<Shape, { body: string; lines: ReactNode }> = {
  coat: {
    body: 'M78 34l22 10 22-10 34 18 16 92-20 4-14-52 8 144H54l8-144-14 52-20-4 16-92z',
    lines: <path d="M78 34l22 34 22-34M100 68v172M61 128h78M61 138h78M70 166h20M110 166h20" />,
  },
  shirt: {
    body: 'M78 52l22 10 22-10 36 20 14 84-22 4-12-44 2 98H60l2-98-12 44-22-4 14-84z',
    lines: (
      <>
        <path d="M78 52l22 30 22-30M78 52l-4 22 26 8 26-8-4-22M100 82v132" />
        <path d="M106 100h.1M106 124h.1M106 148h.1M106 172h.1M106 196h.1" strokeWidth="5" />
      </>
    ),
  },
  hoodie: {
    body: 'M74 56c4-26 48-26 52 0l36 18 14 88-24 4-12-40v88H60v-88l-12 40-24-4 14-88z',
    lines: <path d="M74 56c6 22 46 22 52 0M92 74v30M108 74v30M74 158h52l8 34H66zM60 202h80" />,
  },
  jeans: {
    body: 'M66 36h68l10 206h-34L100 104 90 242H56z',
    lines: <path d="M65 50h70M100 50v54M66 62c2 14 12 18 22 18M134 62c-2 14-12 18-22 18" />,
  },
  tee: {
    body: 'M76 62l24 10 24-10 40 22-14 40-18-8v104H68V116l-18 8-14-40z',
    lines: <path d="M76 62c6 22 42 22 48 0M68 116V92M132 116V92" />,
  },
  skirt: {
    body: 'M72 60h56l28 164H44z',
    lines: <path d="M70 74h60M84 74L70 224M100 74v150M116 74l14 150" />,
  },
  scarf: {
    body: 'M70 40h60l8 176H62z',
    lines: <path d="M64 200h72M70 216v14M84 216v14M100 216v14M116 216v14M130 216v14" />,
  },
  bag: {
    body: 'M48 108h104l10 116H38z',
    lines: <path d="M72 108c0-60 56-60 56 0M44 132h112" />,
  },
};

type PictureProps = {
  /** The id of a good. */
  product: string;
  colour: ColourId;
  /** What is on it. Without it the text beside it says enough. */
  label?: string;
  className?: string;
};

export function Picture({ product, colour, label, className }: PictureProps) {
  const { body, lines } = shapes[productOf(product).shape];
  return (
    <svg
      viewBox="0 0 200 270"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
    >
      <path
        d={body}
        fill={swatches[colour]}
        strokeWidth="1.5"
        strokeLinejoin="round"
        className="stroke-field-border"
      />
      <g
        fill="none"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-field-border"
      >
        {lines}
      </g>
    </svg>
  );
}
