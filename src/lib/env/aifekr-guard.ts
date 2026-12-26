import { exampleKeyIsAllowed, isExampleKey } from './master-keys';

type Source = Record<string, string | undefined>;

/** These are ours alone. The same value under another name means settings were mixed up. */
const PRIVATE = [
  'CRM_DATABASE_URL',
  'CRM_DATABASE_ADMIN_URL',
  'CRM_DATABASE_OWNER_URL',
  'CRM_DATABASE_PLATFORM_URL',
  'CRM_ADMIN_DATABASE_URL',
  'CRM_PARTNER_DATABASE_URL',
  'CRM_REDIS_URL',
  'CRM_S3_SECRET_KEY',
  'CRM_MASTER_KEY',
  'CRM_MASTER_KEYS_READONLY',
];

/** The value, and for "name:key,name:key" also each part, because another project has only the key. */
const secretsIn = (name: string, value: string) =>
  name.startsWith('CRM_MASTER_KEY')
    ? [value, ...value.split(',').flatMap((entry) => [entry, entry.slice(entry.indexOf(':') + 1)])]
    : [value];

function decode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Host, user, database name and so on are judged one by one: "crm" in one does not excuse another. */
function isMarkedAsAifekr(value: string) {
  return decode(value)
    .toLowerCase()
    .split(/[\s/@:?&=#,;]+/)
    .some((part) => /aifekr|(^|[^a-z])ai[-_]?platform/.test(part) && !part.includes('crm'));
}

/** Returns why this value must be refused, or undefined. The reason never contains the value. */
export function aifekrProblem(name: string, value: string, source: Source): string | undefined {
  if (/^(file|sqlite):/i.test(value)) {
    return 'is a SQLite file address. AIFekr CRM uses its own PostgreSQL';
  }
  if (/^\$?\{?[A-Z][A-Z0-9]*(_[A-Z0-9]+)+\}?$/.test(value)) {
    return 'contains the name of a variable instead of a value';
  }
  if (isMarkedAsAifekr(value)) {
    return 'is marked as belonging to AIFekr. AIFekr CRM must have its own services and keys';
  }
  if (name.startsWith('CRM_MASTER_KEY') && isExampleKey(value) && !exampleKeyIsAllowed(source)) {
    return 'is the public example key. Production needs its own random key';
  }
  if (PRIVATE.includes(name)) {
    const secrets = secretsIn(name, value);
    const other = Object.keys(source).find(
      (key) => !/^CRM_/i.test(key) && secrets.includes(source[key]?.trim() || ' '),
    );
    if (other) return `has the same value as ${other}. AIFekr CRM must have its own value`;
  }
  return undefined;
}
