/** The 17 industries of SPEC section 4. Only the names; the template of each comes in stage 03. */
export const INDUSTRIES = [
  'online_business',
  'instagram_shop',
  'manufacturing',
  'trading',
  'hardware',
  'building_equipment',
  'medical_equipment',
  'clinic',
  'services_repairs',
  'education',
  'immigration_tourism',
  'legal',
  'contracting',
  'software_it',
  'advertising_consulting',
  'real_estate',
  'insurance',
] as const;

export type Industry = (typeof INDUSTRIES)[number];
export const isIndustry = (name: string): name is Industry =>
  (INDUSTRIES as readonly string[]).includes(name);
