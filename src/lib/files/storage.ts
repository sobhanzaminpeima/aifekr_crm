import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { parseEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';

export function privateStore() {
  const env = parseEnv(process.env);
  const endpoint = env.CRM_S3_ENDPOINT;
  const Bucket = process.env.NODE_ENV === 'test' ? 'aifekr-crm-test' : 'aifekr-crm-private';
  const client = new S3Client({
    region: env.CRM_S3_REGION,
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: env.CRM_S3_ACCESS_KEY, secretAccessKey: env.CRM_S3_SECRET_KEY },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  return {
    async ensureLocal() {
      if (!['localhost', '127.0.0.1'].includes(new URL(endpoint).hostname))
        throw new AppError('access.denied');
      try {
        await client.send(new HeadBucketCommand({ Bucket }));
      } catch (e) {
        if (!(e instanceof Error) || e.name !== 'NotFound') throw e;
        await client.send(new CreateBucketCommand({ Bucket }));
      }
    },
    /** The storage of this computer makes its bucket itself. On a server the installation made it. */
    async ready() {
      if (['localhost', '127.0.0.1'].includes(new URL(endpoint).hostname)) await this.ensureLocal();
    },
    async list(Prefix: string) {
      const keys: string[] = [];
      let ContinuationToken: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken }),
        );
        keys.push(...(page.Contents ?? []).flatMap(({ Key }) => (Key ? [Key] : [])));
        ContinuationToken = page.NextContinuationToken;
      } while (ContinuationToken);
      return keys;
    },
    async write(Key: string, Body: Uint8Array) {
      await client.send(
        new PutObjectCommand({ Bucket, Key, Body, ContentType: 'application/octet-stream' }),
      );
    },
    async read(Key: string) {
      const { Body } = await client.send(new GetObjectCommand({ Bucket, Key }));
      if (!Body) throw new AppError('not_found');
      return Body.transformToByteArray();
    },
    async discard(Key: string) {
      await client.send(new DeleteObjectCommand({ Bucket, Key }));
    },
    // Never send the S3 bearer credential to a browser. Authenticate the member
    // before redeeming the short link, even if the application URL is shared.
    async download(Key: string) {
      const link = await getSignedUrl(client, new GetObjectCommand({ Bucket, Key }), {
        expiresIn: 60,
      });
      const answer = await fetch(link, { redirect: 'error', cache: 'no-store' });
      if (!answer.ok) throw new AppError('not_found');
      return new Uint8Array(await answer.arrayBuffer());
    },
    close() {
      client.destroy();
    },
  };
}
export type Store = ReturnType<typeof privateStore>;
