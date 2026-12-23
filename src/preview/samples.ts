/** Colours that a reseller could give. They are input for brandFrom(), never colours of a component. */
export const samples = {
  own: '#ae3d09',
  green: '#0f766e',
  purple: '#8b5cf6',
  yellow: '#ffd400',
  blue: '#2563eb',
  red: '#b91c1c',
  grey: '#6b7280',
} as const;
export type SampleName = keyof typeof samples;

/** Colours of an invented product, as its owner would choose them. */
export const swatches = {
  cream: '#efe3cb',
  olive: '#6d7038',
  navy: '#25324d',
  green: '#2f6b4f',
  white: '#fafafa',
  black: '#1c1c1e',
  grey: '#8b8f96',
} as const;
