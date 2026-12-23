type Plural = { readonly other: string };

/** The same keys as `Source`, with any texts. Languages may have different plural forms. */
export type Shape<Source> = {
  readonly [Name in keyof Source]: Source[Name] extends string
    ? string
    : Source[Name] extends Plural
      ? { readonly [Form in Exclude<Intl.LDMLPluralRule, 'other'>]?: string } & Plural
      : Shape<Source[Name]>;
};
