import type { provider as fa } from '../fa/provider';
import type { Shape } from '../shape';

export const provider: Shape<typeof fa> = {
  title: 'Who serves you',
  by: '“{name}” serves your business.',
  direct: 'We serve your business ourselves.',
  contact: 'How to reach them',
  phone: 'Phone',
  email: 'Email',
  chat: 'Online chat',
  noContact: 'No contact has been saved yet. Write a message here.',
  write: 'Write a message',
  banner: {
    label: 'Messages of your provider',
    unread: {
      one: 'You have {count} conversation with news.',
      other: 'You have {count} conversations with news.',
    },
    read: 'See the messages',
    move: 'A suggestion to move waits for your answer.',
    see: 'See the suggestion',
  },
  move: {
    title: 'A suggestion to move',
    to: 'It is suggested that “{name}” serves you from now on.',
    toUs: 'It is suggested that we serve you ourselves from now on.',
    keeps:
      'Your data, your people and the time you have paid for stay as they are. From the next renewal you pay the new side.',
    until: 'You can answer until {day}. Nothing changes without your yes.',
    reason: 'Reason: {reason}',
    yes: 'I agree',
    yesTitle: 'Do you agree to move?',
    yesDone: 'You have moved',
    no: 'I do not agree',
    noTitle: 'Do you want to stay?',
    noText: 'The suggestion is closed and everything stays as it was.',
    noDone: 'You stay where you are',
  },
  leave: {
    title: 'You can go on with us directly',
    text: 'Your provider did not renew the plan, or its work with us has stopped. Your work is not interrupted. If you like, you become our customer directly, without asking anybody, with all data and the time you have paid for.',
    do: 'Go on directly',
    ask: 'Go on with us directly from now on?',
    done: 'You are our customer now',
  },
  past: 'Earlier moves',
  pastLine: 'From {from} to {to}',
  us: 'us',
  site: {
    none: 'There is no business with “{name}” for this number. Ask them to begin.',
  },
  plan: {
    until: 'It runs until {day}.',
    late: 'The time of the plan ended on {day}. Everything goes on as before until {grace}.',
    text: 'Your plan, its renewal and its payment are with “{name}”. Write to them for a change.',
  },
  messages: {
    title: 'Support messages',
    text: 'Conversations with the side that serves your business. Your customers are not here.',
    none: 'There are no messages yet',
    noneText: 'Write here when you have a question or a problem.',
    write: 'New message',
    over: 'This conversation was with your former provider.',
  },
};
