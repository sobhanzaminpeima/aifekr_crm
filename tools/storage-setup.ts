// Makes the bucket for the files of the businesses on a new server. Safe to run again.
import { privateStore } from '@/lib/files/storage';

privateStore()
  .ensure()
  .then(() => console.log('The storage is ready.'))
  .catch((error: unknown) => {
    console.error(`storage-setup failed. ${error instanceof Error ? error.message : 'Unknown.'}`);
    process.exit(1);
  });
