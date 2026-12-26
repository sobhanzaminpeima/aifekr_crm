// Whole texts of contracts, by the region of the business and not by the language of the page.

/** To begin with. A business makes its own text of it, and a lawyer reads it. */
export const STARTERS: Record<'iran' | 'other', readonly { name: string; body: string }[]> = {
  iran: [
    {
      name: 'فروش کالا یا ارائهٔ خدمت',
      body: `قرارداد شمارهٔ {{number}}

این قرارداد در تاریخ {{date}} میان {{business}} به نشانی {{business_address}} (فروشنده) و {{customer}} به نشانی {{customer_address}} (خریدار) بسته شد.

ماده ۱. موضوع
{{موضوع قرارداد}}

ماده ۲. مبلغ و پرداخت
مبلغ کل قرارداد {{amount}} است و به این ترتیب پرداخت می‌شود: {{شیوه پرداخت}}

ماده ۳. مدت
قرارداد از {{start}} آغاز می‌شود و تا {{end}} اعتبار دارد.

ماده ۴. تعهد دو طرف
فروشنده موضوع قرارداد را در مدت مقرر و با کیفیت توافق‌شده تحویل می‌دهد. خریدار مبلغ را سر موعد می‌پردازد.

ماده ۵. پایان دادن به قرارداد
اگر یکی از دو طرف به تعهد خود عمل نکند، طرف دیگر می‌تواند با اعلام کتبی و گذشت ۱۰ روز قرارداد را پایان دهد.

ماده ۶. اختلاف
دو طرف نخست با گفت‌وگو و سپس از راه مرجع قانونی صالح اختلاف را حل می‌کنند.

امضای فروشنده                                        امضای خریدار`,
    },
  ],
  other: [
    {
      name: 'Sale of goods or services',
      body: `Agreement no. {{number}}

This agreement is made on {{date}} between {{business}}, {{business_address}} (the seller), and {{customer}}, {{customer_address}} (the buyer).

1. Subject
{{subject}}

2. Price and payment
The total price is {{amount}}. It is paid as follows: {{payment terms}}

3. Term
The agreement begins on {{start}} and ends on {{end}}.

4. Obligations
The seller delivers the subject of the agreement on time and in the agreed quality. The buyer pays on time.

5. Termination
If one party does not meet its obligations, the other may end the agreement with 10 days written notice.

6. Disputes
The parties first try to settle a dispute by talking, then before the competent court.

Seller                                        Buyer`,
    },
  ],
};
