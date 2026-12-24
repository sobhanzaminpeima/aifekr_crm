import { localDigits } from '@/lib/text/digits';
import type { Messages } from '@/messages';
import type { Locale } from './locale';

/** A text that depends on a number: { one: '{count} item', other: '{count} items' }. */
type Plural = { readonly other: string };
type Leaf = string | Plural;

/** Every address of a text, for example "home.heading". */
type KeyOf<Node> = {
  [Name in keyof Node & string]: Node[Name] extends Leaf ? Name : `${Name}.${KeyOf<Node[Name]>}`;
}[keyof Node & string];

type At<Node, Key extends string> = Key extends `${infer Head}.${infer Rest}`
  ? Head extends keyof Node
    ? At<Node[Head], Rest>
    : never
  : Key extends keyof Node
    ? Node[Key]
    : never;

type Names<Text> = Text extends `${string}{${infer Name}}${infer Rest}`
  ? Name | Names<Rest>
  : never;
type Params<Text> = Text extends Plural
  ? { count: number } & { [Name in Exclude<Names<Text['other']>, 'count'>]: string | number }
  : { [Name in Names<Text>]: string | number };
type Args<Text> = [keyof Params<Text>] extends [never] ? [] : [params: Params<Text>];

export type MessageKey = KeyOf<Messages>;
/** The texts that are also sent to the browser. */
export type UiKey = Extract<MessageKey, `ui.${string}`>;

/** Gives the text of a key. The names in {braces} are required parameters. */
export interface Translate<Keys extends MessageKey = MessageKey> {
  <Key extends Keys>(key: Key, ...args: Args<At<Messages, Key>>): string;
  readonly locale: Locale;
}

/** For components used on the server and in the browser: they may use only the "ui" texts. */
export type UiTranslate = Translate<UiKey>;

export function createTranslate<Keys extends MessageKey>(
  locale: Locale,
  messages: object,
): Translate<Keys> {
  const plural = new Intl.PluralRules(locale);

  const translate = (key: string, params: Record<string, string | number> = {}) => {
    let node: unknown = messages;
    for (const name of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[name];
    if (typeof node === 'object' && node !== null && 'other' in node) {
      const forms = node as Record<string, string>;
      node = forms[plural.select(Number(params.count))] ?? forms.other;
    }
    if (typeof node !== 'string') throw new Error(`Unknown message key: ${key}`);
    return node.replace(/\{(\w+)\}/g, (_, name: string) => {
      const value = params[name];
      if (value === undefined) throw new Error(`Message ${key} needs {${name}}`);
      // Texts stay as given: a code or a phone number keeps its digits.
      return typeof value === 'number' ? localDigits(value, locale) : value;
    });
  };
  return Object.assign(translate, { locale }) as unknown as Translate<Keys>;
}
