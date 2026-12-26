import type { talk as fa } from '../fa/talk';
import type { Shape } from '../shape';

export const talk: Shape<typeof fa> = {
  subject: 'Subject',
  text: 'Message',
  file: 'File',
  fileHint: 'A picture or a PDF, up to 900 kB',
  send: 'Send',
  sent: 'The message is there',
  open: 'Open',
  closed: 'Closed',
  myTurn: 'Waits for your answer',
  unread: { one: '{count} new message', other: '{count} new messages' },
  read: 'Read',
  notRead: 'Not read yet',
  you: 'You',
  close: 'Close the conversation',
  closeDone: 'The conversation is closed',
  back: 'All conversations',
  answer: 'Answer',
  over: 'The other side of this conversation has changed. You can only read it.',
  fileStates: {
    quarantine: 'Not scanned yet, so it cannot be opened',
    clean: 'Ready',
    refused: 'Refused',
  },
  problems: {
    text: 'Please write the message.',
    subject: 'Please write the subject.',
    file: 'This file is not accepted. Choose a smaller picture or PDF.',
    over: 'The other side of this conversation has changed. Please begin a new one.',
  },
};
