import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';

const sha = (data: string | Buffer) => createHash('sha256').update(data).digest();
const b64 = (data: Buffer) => data.toString('base64url');

// The few kinds of CBOR that a registration needs.
const head = (kind: number, n: number) =>
  n < 24
    ? Buffer.from([(kind << 5) | n])
    : n < 256
      ? Buffer.from([(kind << 5) | 24, n])
      : Buffer.from([(kind << 5) | 25, n >> 8, n & 255]);
const text = (value: string) => Buffer.concat([head(3, value.length), Buffer.from(value)]);
const bytes = (value: Buffer) => Buffer.concat([head(2, value.length), value]);

/** A device that keeps passkeys, as far as a server can see. */
export class TestDevice {
  id = randomBytes(16);
  counter = 0;
  userHandle = '';
  private key: KeyObject;
  private publicKey: Buffer;

  constructor(private origin: string) {
    const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    this.key = pair.privateKey;
    const { x, y } = pair.publicKey.export({ format: 'jwk' });
    this.publicKey = Buffer.concat([
      Buffer.from('a5010203262001215820', 'hex'),
      Buffer.from(x!, 'base64url'),
      Buffer.from('225820', 'hex'),
      Buffer.from(y!, 'base64url'),
    ]);
  }

  private data(flags: number, more = Buffer.alloc(0)) {
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(this.counter);
    const host = sha(new URL(this.origin).hostname);
    return Buffer.concat([host, Buffer.from([flags]), counter, more]);
  }
  private client(type: string, challenge: string) {
    return Buffer.from(JSON.stringify({ type, challenge, origin: this.origin }));
  }

  /** navigator.credentials.create() */
  register(options: { challenge: string; user: { id: string } }) {
    this.userHandle = options.user.id;
    const size = Buffer.from([0, this.id.length]);
    const own = Buffer.concat([Buffer.alloc(16), size, this.id, this.publicKey]);
    // Person present, verified, and a key inside.
    const data = this.data(0x45, own);
    const attestation = Buffer.concat([
      Buffer.from([0xa3]),
      text('fmt'),
      text('none'),
      text('attStmt'),
      Buffer.from([0xa0]),
      text('authData'),
      bytes(data),
    ]);
    return {
      id: b64(this.id),
      rawId: b64(this.id),
      type: 'public-key',
      response: {
        clientDataJSON: b64(this.client('webauthn.create', options.challenge)),
        attestationObject: b64(attestation),
        transports: ['internal'],
      },
    };
  }

  /** navigator.credentials.get(). `flags` 5: present and verified; 1: only present. */
  answer({ challenge }: { challenge: string }, flags = 5) {
    const data = this.data(flags);
    const client = this.client('webauthn.get', challenge);
    return {
      id: b64(this.id),
      rawId: b64(this.id),
      type: 'public-key',
      response: {
        clientDataJSON: b64(client),
        authenticatorData: b64(data),
        signature: b64(sign('sha256', Buffer.concat([data, sha(client)]), this.key)),
        userHandle: this.userHandle as string | undefined,
      },
    };
  }
}
