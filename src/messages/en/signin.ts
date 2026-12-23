import type * as fa from '../fa/signin';
import type { Shape } from '../shape';

export const signin = {
  title: 'Sign in',
  text: 'Write your mobile number and we send you a code. If you are new, start here too.',
  phone: 'Mobile number',
  phoneProblem: 'This number is not correct. Write it like 0912 123 4567.',
  landline: 'This is a landline. Write a mobile number that can receive messages.',
  send: 'Send the code',
  notSent:
    'The code was not sent, because the message service does not answer. Please try again in a few minutes.',
  waitSeconds: {
    one: 'You can ask for a new code in {count} second.',
    other: 'You can ask for a new code in {count} seconds.',
  },
  waitMinutes: {
    one: 'Codes were asked for several times. Please try again in {count} minute.',
    other: 'Codes were asked for several times. Please try again in {count} minutes.',
  },
  codeProblem: 'The code has 6 digits.',
  codeWrong: {
    one: 'This code is not correct. You can try {count} more time.',
    other: 'This code is not correct. You can try {count} more times.',
  },
  codeExpired: 'This code is too old, or a newer one was sent. Please ask for a new code.',
  closedAccount: 'This account is closed and cannot be used to sign in.',
  codePage: {
    title: 'Write the code from the message',
    text: 'If the number {phone} is correct, the code arrives in a moment.',
    code: '6-digit code',
    enter: 'Sign in',
    again: 'Send a new code',
    sentAgain: 'A new code is on its way. The older one no longer works.',
    otherPhone: 'Change the number',
    blockedTitle: 'The code was wrong several times',
    blockedText:
      'To protect the account, this code no longer works. Ask for a new code and try again.',
  },
  chooseTitle: 'Where do you work?',
  chooseText: 'With this number you are a member of these businesses.',
  suspended: 'This business is closed for now',
  cannotEnter: 'This business is not open for you. Ask its manager, or choose another business.',
  noneTitle: 'You are not in a business yet',
  noneText:
    'You are signed in, but this number is not registered in any business. If a colleague has added you, ask them to check the number.',
  signOut: 'Sign out',
} as const satisfies Shape<typeof fa.signin>;

export const person = {
  menu: 'Your account',
  changeBusiness: 'Go to another business',
} as const satisfies Shape<typeof fa.person>;

export const roles = {
  owner: 'Owner',
  manager: 'Manager',
  branch_manager: 'Branch manager',
  seller: 'Seller',
  support: 'Support',
  cashier: 'Cashier',
  accountant: 'Accountant',
  storekeeper: 'Storekeeper',
  custom: 'Special role',
} as const satisfies Shape<typeof fa.roles>;
