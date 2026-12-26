import { contractPaper } from '@/lib/invoices/files';
import { idIn, paperResponse, roundIn } from '../../../invoices/file';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = await idIn(params);
  return paperResponse((scope) => contractPaper(scope, id, roundIn(request)));
}
