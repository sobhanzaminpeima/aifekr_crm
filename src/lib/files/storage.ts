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

export type StoreAddress = {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
};
/** The bucket with the files of all businesses. */
export const PRIVATE_BUCKET = 'aifekr-crm-private';

export function privateStore() {
  const env = parseEnv(process.env);
  return openStore({
    endpoint: env.CRM_S3_ENDPOINT,
    region: env.CRM_S3_REGION,
    accessKeyId: env.CRM_S3_ACCESS_KEY,
    secretAccessKey: env.CRM_S3_SECRET_KEY,
    bucket: process.env.NODE_ENV === 'test' ? 'aifekr-crm-test' : PRIVATE_BUCKET,
  });
}

export function openStore(address: StoreAddress) {
  const { endpoint, region, accessKeyId, secretAccessKey, bucket: Bucket } = address;
  const client = new S3Client({
    region,
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    // Without these a storage that takes a request and never answers would hold a worker for ever.
    requestHandler: { connectionTimeout: 5_000, socketTimeout: 30_000 },
  });
  return {
    async ensureLocal() {
      if (!['localhost', '127.0.0.1'].includes(new URL(endpoint).hostname))
        throw new AppError('access.denied');
      await this.ensure();
    },
    /** For the installation: makes the bucket if it is not there. */
    async ensure() {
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
    /** With what changes when the content changes, and since when it is there. */
    async details(Prefix: string) {
      const found: { key: string; bytes: number; tag: string; at: Date }[] = [];
      let ContinuationToken: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken }),
        );
        for (const { Key, Size, ETag, LastModified } of page.Contents ?? []) {
          if (!Key) continue;
          found.push({
            key: Key,
            bytes: Size ?? 0,
            tag: ETag ?? '',
            at: LastModified ?? new Date(0),
          });
        }
        ContinuationToken = page.NextContinuationToken;
      } while (ContinuationToken);
      return found;
    },
    async list(prefix: string) {
      return (await this.details(prefix)).map(({ key }) => key);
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
