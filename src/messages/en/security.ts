import type * as fa from '../fa/security';
import type { Shape } from '../shape';

export const security = {
  proofNeeded: 'For this, please show once more that it is you.',
  alerts: {
    plan_renewal: 'The plan of “{business}” ends on {day}. Pay {amount} to go on.',
    plan_paid: 'The plan of “{business}” is paid.',
    plan_paid_twice: 'Money came for “{business}” without an open bill. We give it back.',
    plan_unpaid:
      'The plan of “{business}” is over and not paid. Everything works until the grace period ends.',
    plan_ended: 'The plan of “{business}” has ended and the free plan began. No data was deleted.',
    plan_trial_over: 'The trial of “{business}” is over. Your data is still there.',
    plan_wish_gone:
      'The plan “{plan}” that you chose for later is not sold any more. “{business}” keeps its present plan. You can choose another one.',
    plan_paused: 'The plan of “{business}” is paused.',
    plan_pause_over: 'The pause of “{business}” is over.',
    automation_stopped:
      'The automation “{name}” was stopped for safety. See why on the automation page.',
    automation_note: '“{name}”: {text}',
    webhook_off:
      'Events are not sent to {host} any more, because it did not answer for three days. Check the address and switch it on again.',
    target_reached: 'You have reached the sales target of this month.',
    order_placed: 'Order {number} was placed at “{business}”.',
    order_paid: 'Order {number} at “{business}” is paid. Prepare it.',
    order_problem:
      'Order {number} at “{business}” needs you: money came in that does not fit the order, or the goods are gone.',
    invoice_paid: 'The money for invoice {number} in “{business}” has arrived.',
    invoice_problem:
      'Invoice {number} in “{business}” needs a look: its cheque bounced, too much money came, or its payment is unclear.',
    payment_account_refused:
      'Zarinpal refused the payment of a customer of “{business}” because of the ID or the address of the gateway. See the settings “Money and invoices”.',
    payment_account_changed:
      'The payment gateway of “{business}” was changed or removed. If it was not you, look at the money settings now.',
    money_day:
      'Money of “{business}”: {got} came in yesterday. Overdue: {overdue}. Invoices due soon: {due}, cheques: {cheques}.',
    buyer_waits: 'A buyer at “{business}” waits for your answer.',
    new_device: 'A new device signed in to your account: {device}. If it was not you, sign it out.',
    password_changed: 'The password of your account was changed.',
    password_removed: 'The password of your account was removed.',
    password_leaked:
      'The password of your account was found in a list of leaked passwords. Please set another one now.',
    passkey_added: 'The passkey "{name}" was added to your account.',
    passkey_removed: 'The passkey "{name}" was removed from your account.',
    passkey_suspicious:
      'A sign-in with the passkey "{name}" was refused, because there may be a copy of it. Remove it and make a new one.',
    authenticator_added: 'An authenticator app was connected to your account.',
    authenticator_removed: 'The authenticator app was removed from your account.',
    recovery_codes_first: 'Recovery codes were made for your account. Keep them in a safe place.',
    recovery_codes_made: 'New recovery codes were made. The older ones no longer work.',
    recovery_code_used: 'One of the recovery codes of your account was used.',
    second_factor_failed:
      'Somebody passed the first step of the sign-in to your account and failed the second one several times. If it was not you, change your password and check your SIM card.',
    recovery_failed:
      'Somebody tried several times to take over your account with your number and wrong recovery codes. If it was not you, keep your recovery codes safe and tell them to nobody.',
    proof_failed:
      'On one of the devices that are signed in to your account, somebody tried several times to show that it is you, and failed. If it was not you, sign out the devices that you do not know.',
    phone_change_started:
      'Somebody asked to change the number of your account to {phone}. If it was not you, cancel it now.',
    phone_change_cancelled: 'The change of your number to {phone} was cancelled.',
    phone_changed: 'The number of your account is now {phone}.',
    phone_change_failed:
      'The number of your account was not changed to {phone}, because this number now has another account.',
    owner_phone_change_started:
      'Somebody asked to change the sign-in number of {person} ({phone}), who is also an owner of "{business}". Please ask that person: if it was somebody else, the request must be cancelled now.',
    role_changed: 'Your role in "{business}" was changed.',
    credit_warning: 'Agent credit reached a warning or spending limit.',
    morning:
      'Morning report. {due} tasks due, {open} open deals, {waiting} unanswered and {queue} pending approvals in recent lists.',
    backup_created: 'An encrypted customer backup was created.',
    export_requested:
      'An owner asked for a full export of the business. If it was not you or your partner, sign out unknown devices now.',
    export_ready:
      'The full export is ready and stays for 24 hours on the page about the data of the business.',
    erasure_requested:
      'An owner asked to delete all data of the business. Nothing is deleted for 30 days, and every owner can take it back.',
    erasure_cancelled: 'The request to delete the business was taken back. Nothing was deleted.',
    erasure_approved:
      'The request to delete “{business}” was checked and approved. Until the end of the waiting time you can still take it back.',
    welcome:
      'Welcome. Next step: connect the chat of your website and answer the first message. The step-by-step help is right below.',
    first_result: 'Your first answer or approval is recorded. Go on in the inbox.',
    weekly:
      'Last week you answered {answered} conversations, added {deals} deals and approved {approved} proposals. Conversations without an answer: {unanswered}.',
    weekly_weak:
      'Last week there was no answer and no new deal. Conversations without an answer: {unanswered}. Start in the inbox, or check the channel.',
    weekly_saved:
      'Last week {answered} conversations were answered. The agents finished {automated} of them; about {minutes} minutes of your team (counted as 4 minutes each). New deals: {deals}. Unanswered: {unanswered}.',
    first_steps_channel:
      'One step is missing for your first result: connect your channel, so that customers reach you here. Write to us when you are stuck.',
    first_steps_answer:
      'Your channel is connected. Next, answer the first message or say yes to the first proposal of an agent.',
    use_falls:
      'You came here less than usual this week. Does something make your work hard? Write us one sentence and we will put it right.',
    sorry_late:
      'We answered your message late. We are sorry. We are working on it and will write the result here.',
    sorry_answers:
      'Some answers of the agents were wrong this week and you corrected them. We are sorry. The agents learn from your corrections. Tell us when it happens again.',
    monthly:
      'Last month you answered {answered} conversations ({before} the month before) and {deals} deals were added. An idea for this month: plan a follow-up for every open deal.',
    monthly_unanswered:
      'Last month you answered {answered} conversations ({before} the month before) and {deals} deals were added. {unanswered} conversations have no answer. An idea for this month: begin with these.',
    monthly_weak:
      'Last month there was no answer and no new deal. Conversations without an answer: {unanswered}. Begin by connecting a channel or answering one conversation; write to us for help.',
    tip_automation:
      'You have many deals now. With a simple automation, the follow-up of each new deal comes into the list of tasks by itself.',
    tip_knowledge:
      'Write the questions that come again and again once into the knowledge of the business, and the agents answer from it.',
    tip_target:
      'Your sales are running. Set a target for this month and see every day how much is left.',
    anniversary: 'We have worked together for {years} years. Thank you for being here.',
    year_results:
      'In the past year you answered {answered} conversations and added {deals} deals. Your period ends on {day}.',
    after_leaving:
      'Your plan has ended. Thank you for your time with us. Your data is still there, and you can export all of it whenever you like.',
    reason_fixed: 'What made you leave has been put right. Try it again if you like.',
    care_note: '{text}',
    agent_handover: 'A conversation needs a human reply.',
    inbox_received: 'New message in {business}.',
    access_opened: 'Your access to "{business}" is open again.',
    access_closed: 'Your access to "{business}" was closed.',
    ownership_received: 'You are now an owner of "{business}".',
    support_requested:
      '{person} of the support team asks for access to “{business}” to help. Nothing is visible until you allow it.',
    support_ended: 'The access of support to “{business}” was closed.',
    business_suspended:
      '“{business}” was suspended, and nobody has access to it now. Its data stays. Please contact support.',
    business_closed:
      '“{business}” was closed, and nobody has access to it any more. Its data was not deleted. Please contact support if you have a question.',
    business_opened: '“{business}” is active again.',
    plan_transfer_refused:
      'We did not find the transfer for “{business}”: {reason}. The bill is still open.',
    plan_refunded:
      'The money of the plan of “{business}” was sent back. The bill has the reference.',
    credit_dispute_decided:
      'We have answered the dispute of “{business}” about a credit. See the page of the credits.',
    provider_unpaid:
      'The plan of “{business}” was not renewed. Please talk to {provider}. For now everything works as before. If you like, you can move on the page of the provider.',
    provider_released:
      '{provider} has not renewed the plan of “{business}” for some time. Your data is safe. On the page of the provider you can export it or move.',
    move_asked:
      'There is a proposal to change who serves “{business}”. Nothing changes until you accept it.',
    gift_given: '“{business}” received {units} credits as a gift.',
    thanks_received: 'Somebody at {business} said thank you to you.',
    referral_earned: 'You received {units} credits for recommending us to another business.',
    plan_changed: 'The subscription of “{business}” was changed to “{plan}”.',
  },
  menu: {
    news: { one: 'Security news, {count} new', other: 'Security news, {count} new' },
    person: { one: '{name}, {count} new thing', other: '{name}, {count} new things' },
    invitations: { one: '{count} invitation for you', other: '{count} invitations for you' },
  },
  unknownDevice: 'Unknown device',
  unnamedOwner: 'one of the owners',

  ways: {
    label: 'Other ways to sign in',
    password: 'Sign in with a password',
    passkey: 'Sign in with a passkey',
    recover: 'I cannot use my number',
    phone: 'Sign in with a code by message',
  },
  tryLater: {
    one: 'This was tried several times. Please try again in {count} minute.',
    other: 'This was tried several times. Please try again in {count} minutes.',
  },
  busy: 'The server is very busy. Please try again in a moment.',
  passwordStep: {
    title: 'Sign in with a password',
    text: 'Write your mobile number and the password that you have set in your account.',
    password: 'Password',
    enter: 'Sign in',
    wrong: 'The number or the password is not correct. Without a password, use a code by message.',
    empty: 'Write the password.',
  },
  passkeyStep: {
    title: 'Sign in with a passkey',
    text: 'Your device asks for your finger, face or screen lock. We never see it.',
    start: 'Use a passkey',
    failed: 'This passkey did not sign you in. Try again or choose another way.',
    cancelled: 'No passkey was read. Try again when you are ready.',
    unsupported: 'This browser has no passkeys. Please choose another way.',
  },
  second: {
    title: 'One more step',
    text: 'This account has a second step. Now show that it is you.',
    code: 'Code of the app, or a recovery code',
    codeOnly: 'Recovery code',
    hint: 'A code of the app has 6 digits, a recovery code 20.',
    enter: 'Continue',
    notACode: 'A code of the app has 6 digits, a recovery code 20. Please check it.',
    wrong: {
      one: 'This code is not correct. You can try {count} more time.',
      other: 'This code is not correct. You can try {count} more times.',
    },
    again: 'Start the sign-in again',
    expired: 'This step took too long or was wrong several times. Please start the sign-in again.',
  },
  recover: {
    title: 'Did you lose your number?',
    text: 'With one of your recovery codes you can register a new number. It changes after {hours} hours.',
    codeHint: 'A recovery code has 20 digits. The 6-digit code of the app does not work here.',
    notACode: 'A recovery code has 20 digits. Please check it.',
    without:
      'If you have a password or a passkey, sign in with it and change the number in your account. If you have none of these, ask the manager of your business to invite your new number.',
    oldPhone: 'Old number',
    wrong: 'The number or the code is not correct.',
    next: 'Continue',
    numberTitle: 'New number',
    numberText: 'We send a code to the new number, to be sure that it is yours.',
    expired: 'This step took too long. Please start the recovery again.',
    doneTitle: 'Your request is registered',
    doneText:
      'The number of the account changes after {hours} hours. Then sign in with the new number. Do not sign in with it earlier, or a separate account is made. Every device that is signed in is told, and can cancel the request.',
    back: 'Back to the sign-in',
  },
  newPhone: {
    phone: 'New number',
    send: 'Send the code',
    confirm: 'Register the number',
    same: 'This is already the number of your account.',
    taken: 'This number has another account. Please write another number.',
    waiting: 'Another request is waiting. Cancel it first.',
  },

  account: {
    title: 'Your account',
    text: 'Your name, your ways to sign in, and your devices',
    back: 'Back to the account',
    saved: 'Saved.',
    name: 'Your name',
    nameHint: 'Your colleagues see this name.',
    nameProblem: 'Write a short name, 60 letters at most.',
    notFound: 'This no longer exists. Please reload the page.',
    on: 'On',
    off: 'Off',
    none: 'None',
    count: { one: '{count}', other: '{count}' },
    unread: { one: '{count} new', other: '{count} new' },
    smsNote:
      'You sign in with a code by SMS or a password only. SMS is weaker than the other ways, because somebody can take over a SIM card. Add a passkey or an authenticator app, above all when you own the business.',
    proveFirst: 'To see and change this part, first show that it is you.',
    prove: 'Show that it is you',
    firstFactor: 'When the second step is turned on, all other devices are signed out.',
  },
  password: {
    title: 'Password',
    text: 'With a password you can sign in without a message.',
    set: 'Set a password',
    change: 'Change the password',
    new: 'New password',
    hint: 'At least {min} characters. A few words in a row are good.',
    again: 'New password again',
    different: 'These two are not the same.',
    tooShort: 'This password is short. Write at least {min} characters.',
    tooLong: 'This password is long. Write {max} characters at most.',
    leaked:
      'This password is easy to guess or was leaked on the internet. Please choose another one.',
    others: 'A new password signs out all other devices.',
    saved: 'The new password is saved, and the other devices are signed out.',
    remove: 'Remove the password',
    removeTitle: 'Remove the password?',
    removeText: 'Then you sign in only in the other ways. You can set a new password at any time.',
    removed: 'The password was removed.',
  },
  passkeys: {
    title: 'Passkeys',
    text: 'Sign in with your finger, face or the screen lock of your device. The first passkey also turns on the second step.',
    noneTitle: 'You have no passkey yet',
    noneText: 'A passkey is the safest way to sign in, and there is nothing to remember.',
    impossible: 'Passkeys do not work at this address, because the site was opened without a name.',
    add: 'New passkey',
    addText: 'Write a name so that you know it later, such as My phone.',
    name: 'Name of the passkey',
    make: 'Make the passkey',
    added: 'The passkey was made.',
    failed: 'The passkey was not made. Please try again.',
    exists: 'This device already has a passkey.',
    many: 'There can be {count} passkeys at most. Remove one first.',
    created: 'Made on',
    used: 'Last used',
    rename: 'Rename',
    renameOf: 'Rename "{name}"',
    remove: 'Remove the passkey',
    removeOf: 'Remove the passkey "{name}"',
    removeTitle: 'Remove the passkey "{name}"?',
    removeText: 'It can no longer be used to sign in, and all other devices are signed out.',
    removed: 'The passkey was removed.',
  },
  authenticator: {
    title: 'Authenticator app',
    text: 'An app on your phone that makes a new code every 30 seconds. It adds a second step to the sign-in.',
    isOn: 'The app is connected. Every sign-in by message or password also asks for its code.',
    start: 'Connect an app',
    keyTitle: 'Give the key to the app',
    keyText:
      'Scan this picture with the app, or choose to enter a key and write it. If the app is on this device, use the link below.',
    picture:
      'Picture of the key (QR code) for the camera of the app. The same key is written below.',
    key: 'Key',
    open: 'Open in the app',
    secret: 'Show this key to nobody.',
    code: '6-digit code of the app',
    confirm: 'Confirm and turn on',
    wrong: 'This code is not correct. Check the clock of the device and write the next code.',
    notACode: 'The code has 6 digits.',
    expired: 'This key is too old. Please start again.',
    restart: 'Make another key',
    exists: 'An app is already connected.',
    remove: 'Disconnect the app',
    removeTitle: 'Disconnect the app?',
    removeText:
      'The sign-in no longer asks for the code of the app, and all other devices are signed out.',
    removed: 'The app was disconnected.',
  },
  codes: {
    title: 'Recovery codes',
    text: 'If you lose your phone or the app, these codes bring you back to your account. Each works once.',
    unused: { one: 'You have {count} unused code.', other: 'You have {count} unused codes.' },
    noneTitle: 'You have no recovery codes yet',
    noneText: 'Make the codes and keep them on paper in a safe place.',
    make: 'Make the codes',
    remake: 'Make new codes',
    remakeTitle: 'Make new codes?',
    remakeText: 'The older codes stop working at once.',
    shownTitle: 'Keep these codes now',
    shownText: 'They are shown only this once. Write them down or print them, and keep them safe.',
    copy: 'Copy the codes',
    copied: 'The codes were copied.',
    kept: 'I kept them, continue',
  },
  sessions: {
    title: 'Devices',
    text: 'Where you are signed in. If you do not know a device, sign it out.',
    current: 'This device',
    since: 'Signed in',
    seen: 'Last seen',
    name: 'Name of the device',
    rename: 'Rename',
    renameOf: 'Rename "{name}"',
    end: 'Sign out',
    endOf: 'Sign out "{name}"',
    endTitle: 'Sign out "{name}"?',
    endText: 'To work with that device again, somebody has to sign in anew.',
    ended: 'The device was signed out.',
    endAll: 'Sign out all others',
    endAllTitle: 'Sign out all other devices?',
    endAllText: 'Only this device stays signed in.',
    allEnded: 'All other devices were signed out.',
    only: 'Only this device is signed in.',
  },
  news: {
    title: 'Security news',
    text: 'Every important change of your account is written here.',
    noneTitle: 'No news',
    noneText: 'If something changes in the security of your account, you see it here.',
    fresh: 'New',
    read: 'I have read it',
    readAll: 'I have read all',
    general: 'Something changed in the security of your account.',
    devices: 'See the devices',
  },
  phone: {
    title: 'Mobile number',
    now: 'Number of the account',
    text: 'The number changes after {hours} hours, so that you have time to cancel if it was not you. Then all devices are signed out.',
    ownerText:
      'Because you own a business, the wait is longer, and the other owners are told about the request.',
    waitTitle: 'The number is about to change',
    waitText: 'The new number is {phone}. It works from this time on:',
    waitNote:
      'Until then, sign in with the old number. If you sign in with the new one, a separate account is made.',
    cancel: 'Cancel the request',
    cancelTitle: 'Cancel the request?',
    cancelText: 'The account keeps its old number.',
    cancelled: 'The request was cancelled.',
    late: 'This request is no longer waiting. Please reload the page.',
    see: 'See the request',
  },
  prove: {
    title: 'Show that it is you',
    text: 'This is important, so we ask once more.',
    sms: 'Send a code to {phone}',
    smsTitle: 'Code by message',
    codeTitle: 'Code',
    passwordTitle: 'Password',
    password: 'Password of the account',
    confirm: 'Confirm',
    wrong: 'This was not correct. Please try again.',
    otherWay: 'Another way',
    noWayTitle: 'There is no way to confirm here',
    noWayText:
      'Passkeys do not work at this address and you have no other way. Please open the main address of the site.',
  },
} as const satisfies Shape<typeof fa.security>;
