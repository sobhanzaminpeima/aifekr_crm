import { brandCss, brandFrom } from '@/lib/brand';

type BrandStyleProps = {
  /** The one colour that a reseller or a shop has chosen. */
  colour?: string;
  /** From the header x-nonce, see src/proxy.ts. Without it the browser refuses the style. */
  nonce?: string;
};

/**
 * Puts the tones of a reseller or a shop over the action colour. A colour that is hard to read, or
 * looks like one of our signals, is refused when it is saved; if one arrives here anyway, ours stays.
 */
export function BrandStyle({ colour, nonce }: BrandStyleProps) {
  const brand = colour ? brandFrom(colour) : null;
  if (!brand?.ok) return null;
  return <style nonce={nonce} dangerouslySetInnerHTML={{ __html: brandCss(brand) }} />;
}
