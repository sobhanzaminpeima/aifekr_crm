import type { PaymentProvider, Run } from '.';

export const TEST_PROVIDER = 'test';

/**
 * Stands in for a bank. Its own page has the buttons "paid" and "not paid"; what was pressed is kept
 * beside the payment, where only this file reads it, as a real provider keeps it on its own server.
 */
export const testProvider = (run: Run): PaymentProvider => ({
  name: TEST_PROVIDER,
  start: async ({ paymentId, page }) => ({
    reference: 'test-' + paymentId,
    url: page + '/test',
  }),
  verify: async ({ paymentId, reference, amount }) => {
    if (reference !== 'test-' + paymentId) return { status: 'failed' };
    const row = await run(({ tx }) =>
      tx.payment.findFirst({
        where: { id: paymentId, provider: TEST_PROVIDER },
        select: { testState: true },
      }),
    );
    if (row?.testState === 'paid')
      return { status: 'paid', amount, receipt: 'T' + paymentId.slice(-8).toUpperCase() };
    return { status: row?.testState ? 'failed' : 'pending' };
  },
});

/** The buttons of the page of the test bank. The first answer stays. */
export async function answerTest(
  run: Run,
  paymentId: string,
  answer: 'paid' | 'cancelled',
): Promise<void> {
  await run(({ tx }) =>
    tx.payment.updateMany({
      where: { id: paymentId, provider: TEST_PROVIDER, status: 'started', testState: null },
      data: { testState: answer },
    }),
  );
}
