import type { Shape } from '../shape';
import type { trouble as fa } from '../fa/trouble';

export const trouble: Shape<typeof fa> = {
  referral: {
    refused:
      'We could not accept this code. Look at it again. It counts only in the first two weeks and before the first purchase.',
  },
  team: {
    text: 'Write in a sentence or two what you say thanks for.',
    person: 'Choose another colleague.',
    enough: 'You have said thanks 10 times today. Please go on tomorrow.',
  },
  billing: {
    coupon:
      'This code does not work. It may be over or not be for this plan. A code counts only for the first purchase.',
    from_provider: 'Your plan is with your provider. Write to them for a change.',
    price_changed:
      'The price of this plan has just changed. Open the page again to see the new one.',
    payment_waits: 'A payment for this invoice is on its way. Please wait for its result.',
    free_is_cancel: 'To go to the free plan, cancel the subscription at the end of this page.',
    same: 'You already have this plan. Nothing needs to change.',
    paid_ahead: 'The next period is paid already. You can take a smaller plan after it has begun.',
    too_much_left:
      'You have more money left than this plan costs. Take a year, or wait until this period ends.',
    no_trial: 'There is one trial, before the first purchase.',
    nothing_to_end: 'There is no running subscription to end.',
    already_cancelled: 'This subscription is already cancelled.',
    pause_months: 'Choose one, two or three months.',
    no_refund: 'The time for a refund is over, or you had one within the last year.',
    not_open: 'This invoice is not open any more.',
    too_old: 'This invoice is too old. Please choose the plan again.',
    transfer_code:
      'Write the tracking number as the bank gave it: 4 to 40 digits or Latin letters.',
    reason: 'Say in one sentence why this credit is wrong.',
    disputed: 'You have already objected to this credit.',
  },
  payment: {
    unreachable: 'The bank did not answer and no money moved. Try again in a few minutes.',
    amount: 'This amount cannot be paid online. Please pay by transfer.',
    too_large: 'The amount is above the limit for online payments. Please pay by bank transfer.',
  },
  plan: {
    customers_full: 'Your plan has no room for another customer. Take a larger plan to add one.',
    customer_locked:
      'This customer is above the number of your plan. You can read and export them, but changes need a larger plan.',
    automations_full:
      'Your plan allows no more active automations. Switch one off or take a larger plan.',
    users_full:
      'All places of the plan are taken. Close the access of one person or take a larger plan.',
    no_api: 'Your plan does not include connections to other programs.',
    api_day: 'The requests of today are used up.',
  },
  automation: {
    content: 'Something is missing. Look again at the name, the start and each step.',
    fit: 'One step does not fit this start. For example, a stage only makes sense for a deal.',
    end: 'The last step must do something. It cannot be a condition or a wait.',
    too_many: 'You have as many automations as possible. Delete one first.',
    nothing_to_test: 'There is nothing to try this with yet. Make one example first.',
  },
  report: {
    spec: 'This report cannot be made. Choose another measure or group.',
    name: 'Write a short name for the report.',
    too_many: 'You have as many saved reports as possible. Delete one first.',
  },
  target: { content: 'The target is not complete. Look again at the month and the amount.' },
  outreach: {
    content: 'The settings are not complete. Look again at the hours and the numbers.',
    consent: 'This customer has not agreed to such messages.',
    often: 'This customer got a message only recently.',
    no_action: 'There is nothing ready to run for this advice.',
  },
  api: {
    content: 'A name and at least one permission are needed.',
    too_many: 'You have as many as possible. Delete one first.',
    address: 'The address must start with https and be reachable from the internet.',
    scope: 'This key does not have that permission.',
    off: 'This address is off. Switch it on first.',
  },
  talk: {
    text: 'Write a message of up to 4,000 letters.',
    subject: 'Write a short subject.',
    file: 'This file is not accepted. Send a smaller picture or PDF.',
    over: 'This conversation was with your former provider and is closed.',
  },
  provider: {
    over: 'This suggestion is not open any more, or it has changed.',
  },
  proof: { needed: 'Please show once more who you are.' },
};
