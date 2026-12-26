import { invoiceFile } from '@/lib/invoices/files';
import { idIn, paperResponse } from '../../file';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = await idIn(params);
  return paperResponse((scope) => invoiceFile(scope, id));
}
