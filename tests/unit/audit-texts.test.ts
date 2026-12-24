import { globSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { messagesOf } from '@/messages';
import { actionText, AREAS, type Log } from '@/lib/support/describe';
import { VISITS } from '@/lib/support/visits';

// Finds every action that the program writes into one of the two logs, by reading the source. A code
// without a text fails here, and so does one that this test cannot read: say it in EXPANSIONS then.

type Writer = {
  logs: readonly Log[];
  /** Which argument is the action itself. Without it the last argument is the whole entry. */
  place?: number;
};
type Writers = Map<string, Writer>;
const WRITERS: readonly (readonly [string, Writer])[] = [
  ['writeAudit', { logs: ['business'] }],
  ['writeBusinessAudit', { logs: ['business'] }],
  ['writePlatformAudit', { logs: ['platform'] }],
];
/** What can stand in ${…} of an action, by the text of the source. */
const EXPANSIONS: Record<string, readonly string[]> = {
  'use.purpose': ['sign_in', 'prove_again', 'new_phone'],
  // The end of a change of number, in src/lib/security/phone-change.ts.
  status: ['done', 'cancelled', 'taken'],
};

type Found = { log: Log; code: string; where: string };

function codesOf(node: ts.Expression, file: ts.SourceFile): string[] | null {
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) {
    return codesOf(node.expression, file);
  }
  if (ts.isConditionalExpression(node)) {
    const [yes, no] = [codesOf(node.whenTrue, file), codesOf(node.whenFalse, file)];
    return yes && no && [...yes, ...no];
  }
  if (ts.isTemplateExpression(node)) {
    let codes = [node.head.text];
    for (const { expression, literal } of node.templateSpans) {
      const parts = codesOf(expression, file) ?? EXPANSIONS[expression.getText(file)];
      if (!parts) return null;
      codes = codes.flatMap((start) => parts.map((part) => start + part + literal.text));
    }
    return codes;
  }
  const value = ts.isIdentifier(node) && constantOf(node.text, file);
  return value ? codesOf(value, file) : null;
}

/** What stands behind the name of a constant of this file. */
function constantOf(name: string, file: ts.SourceFile): ts.Expression | undefined {
  let value: ts.Expression | undefined;
  const look = (node: ts.Node): void => {
    const isIt =
      ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name;
    const list = isIt && ts.isVariableDeclarationList(node.parent) ? node.parent : null;
    if (isIt && list && list.flags & ts.NodeFlags.Const) value = node.initializer;
    ts.forEachChild(node, look);
  };
  look(file);
  return value;
}

type Helper = { name: string; place: number; isExported: boolean };
/** The function around a node that has this name as one of its parameters. */
function helperOf(value: string, from: ts.Node, file: ts.SourceFile): Helper | undefined {
  for (let node = from; !ts.isSourceFile(node); node = node.parent) {
    if (!ts.isFunctionLike(node)) continue;
    const place = node.parameters.findIndex(({ name }) => name.getText(file) === value);
    if (place < 0) continue;
    const named = ts.isFunctionDeclaration(node) ? node : node.parent;
    if (!ts.isFunctionDeclaration(named) && !ts.isVariableDeclaration(named)) return undefined;
    const statement = ts.isFunctionDeclaration(named) ? named : named.parent.parent;
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    const isExported = !!modifiers?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword);
    return named.name && { name: named.name.getText(file), place, isExported };
  }
}

/** Actions of one file. A function that passes its own parameter on is a writer itself. */
function actionsIn(name: string, source: string, shared: Writers = new Map(WRITERS)) {
  // The name decides: in a .tsx file `<T>(…)` begins an element, in a .ts file a function.
  const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
  const own: Writers = new Map();
  let found: Found[] = [];
  let unread: string[] = [];
  let isNew = true;

  function read(node: ts.CallExpression, { logs, place }: Writer): void {
    const where = `${name}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`;
    const learn = (value: ts.Expression | undefined, isEntry: boolean): boolean => {
      const helper = value && ts.isIdentifier(value) && helperOf(value.text, node, file);
      if (!helper) return false;
      const all = helper.isExported ? shared : own;
      const known = all.get(helper.name);
      const both = [...new Set([...(known?.logs ?? []), ...logs])];
      if (known?.logs.length !== both.length) {
        all.set(helper.name, { logs: both, ...(!isEntry && { place: helper.place }) });
        isNew = true;
      }
      return true;
    };
    const add = (action: ts.Expression) => {
      const codes = codesOf(action, file);
      if (codes) found.push(...codes.flatMap((code) => logs.map((log) => ({ log, code, where }))));
      return codes !== null;
    };
    if (place !== undefined) {
      const action = node.arguments[place];
      if (!action || !(add(action) || learn(action, false))) unread.push(where);
      return;
    }
    const last = node.arguments.at(-1);
    if (learn(last, true)) return;
    const entry = last && ts.isIdentifier(last) ? constantOf(last.text, file) : last;
    const parts = entry && ts.isObjectLiteralExpression(entry) ? [...entry.properties] : [];
    const action = parts.find((part) => part.name?.getText(file) === 'action');
    const spread = parts.find((part) => ts.isSpreadAssignment(part));
    const value =
      action && ts.isShorthandPropertyAssignment(action)
        ? action.name
        : action && ts.isPropertyAssignment(action)
          ? action.initializer
          : undefined;
    const isRead = action
      ? value && (learn(value, false) || add(value))
      : learn(spread?.expression, true);
    if (!isRead) unread.push(where);
  }

  const look = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const writer = own.get(node.expression.text) ?? shared.get(node.expression.text);
      if (writer) read(node, writer);
    }
    ts.forEachChild(node, look);
  };
  // Again while there are new writers: a helper may stand below the calls of it.
  while (isNew) {
    [found, unread, isNew] = [[], [], false];
    look(file);
  }
  return { found, unread };
}

const files = globSync('src/{lib,app}/**/*.{ts,tsx}').filter(
  (name) => !/[\\/]generated[\\/]|[\\/]lib[\\/]audit[\\/]index\.ts$/.test(name),
);
const sources = files.map(
  (name) => [name.replaceAll('\\', '/'), readFileSync(name, 'utf8')] as const,
);
/** Twice: the first time finds the helpers that other files use. */
const shared: Writers = new Map(WRITERS);
const readAll = () => sources.map(([name, source]) => actionsIn(name, source, shared));
readAll();
const all = readAll();
/** The functions of the database write into the log of a business themselves. */
const inSql: Found[] = globSync('prisma/migrations/*/migration.sql').flatMap((name) =>
  [
    ...readFileSync(name, 'utf8').matchAll(
      /insert into (?:public\.)?"(Platform)?AuditLog"[^;]*;/gi,
    ),
  ].flatMap(([statement, isPlatform]) =>
    [...statement.matchAll(/'([a-z_]+\.[a-z_]+)'/g)].map(([, code]) => ({
      log: isPlatform ? ('platform' as const) : ('business' as const),
      code: code!,
      where: name,
    })),
  ),
);
const found = [...all.flatMap((one) => one.found), ...inSql];

describe('the texts of the logs', () => {
  it('reads every action in the source', () => {
    expect(all.flatMap(({ unread }) => unread)).toEqual([]);
    expect(found.length).toBeGreaterThan(80);
    const codes = found.map(({ log, code }) => `${log} ${code}`);
    // One of each way to write it: plain, a constant, a choice, a pattern, a helper, and in SQL.
    expect(codes).toEqual(
      expect.arrayContaining([
        'business branch.create',
        'business invitation.send',
        'platform session.stolen',
        'platform new_phone.blocked',
        'platform passkey.rename',
        'business support_access.take',
      ]),
    );
  });

  it('sees a code that it cannot read, and one behind a helper', () => {
    expect(actionsIn('a.ts', 'writeAudit(scope, { action: codeOf(x) })').unread).toEqual([
      'a.ts:1',
    ]);
    expect(actionsIn('a.ts', 'writeAudit(scope, entryOf(x))').unread).toEqual(['a.ts:1']);
    const helper = `
      const add = (scope, entry) => writePlatformAudit(scope, { ...entry, targetType: 'X' });
      add(scope, { action: 'thing.do' });`;
    expect(actionsIn('a.ts', helper)).toEqual({
      found: [{ log: 'platform', code: 'thing.do', where: 'a.ts:3' }],
      unread: [],
    });
    const second = `
      function wrong(id, action) { writeAudit(scope, { action, targetId: id }); }
      wrong(1, x ? 'thing.wrong' : 'thing.other');
      wrong(1, y);`;
    const { found: codes, unread } = actionsIn('a.ts', second);
    expect(codes.map(({ code }) => code)).toEqual(['thing.wrong', 'thing.other']);
    expect(unread).toEqual(['a.ts:4']);
  });

  it.each(['fa', 'en'] as const)('has a text for every action (%s)', (locale) => {
    const missing = found.filter(({ log, code }) => !actionText(messagesOf[locale], log, code));
    expect(missing).toEqual([]);
  });

  it('has every kind of the business in one group of the filter', () => {
    const grouped = Object.values(AREAS).flat() as string[];
    expect(new Set(grouped).size).toBe(grouped.length);
    expect([...grouped].sort()).toEqual(Object.keys(messagesOf.fa.support.actions).sort());
  });

  it('has a text for everything that support can open', () => {
    expect(Object.keys(messagesOf.fa.support.visits).sort()).toEqual([...VISITS].sort());
  });
});
