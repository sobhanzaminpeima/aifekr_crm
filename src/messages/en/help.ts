import type { help as fa } from '../fa/help';
import type { Shape } from '../shape';

export const help = {
  title: 'Help',
  text: 'Four short guides. Begin with the first; it takes about ten minutes until you answer your first message.',
  back: 'All guides',
  next: 'Next guide:',
  open: 'Open the program',
  start: {
    title: 'From sign-up to the first answer',
    text: 'You need a mobile number and access to your own website.',
    steps: {
      s1: {
        title: 'Sign in',
        text: 'On the page “Sign in”, write your mobile number and then the code from the text message. There is no separate sign-up.',
      },
      s2: {
        title: 'Create the business',
        text: 'Choose the name, the kind of work and the place. You can change the name and the kind of work later in the settings.',
      },
      s3: {
        title: 'Connect the web chat',
        text: 'Go from “Today” to the inbox. In the part for the web chat, write the name of the channel, the full address of your website with https and the branch, and press the button.',
      },
      s4: {
        title: 'Put the code into your website',
        text: 'Copy the code from the same part and put it before the end of the page of your website. If somebody else made the website, send them this one line.',
      },
      s5: {
        title: 'Send a test message',
        text: 'Open your website, press the button of the chat and write a message.',
      },
      s6: {
        title: 'Answer',
        text: 'Go back to the inbox and open the conversation. Write the answer and press “Send”. It is on the website at once.',
      },
    },
  },
  telegram: {
    title: 'Connect Telegram',
    text: 'The live connection to Telegram is off in this version. This guide shows what is needed once it is on.',
    steps: {
      s1: {
        title: 'Make your bot',
        text: 'Talk to the official BotFather in Telegram, make a new bot and get its token. The token is like a password; send it to nobody.',
      },
      s2: {
        title: 'Add the channel',
        text: 'Once the live connection is on, you add the Telegram channel with this token in the inbox, in the part about channels.',
      },
      s3: {
        title: 'Send a test message',
        text: 'Write to the bot from another account. The message must appear in the inbox.',
      },
      s4: {
        title: 'Until then',
        text: 'Use the chat of your website. Everything in the inbox works with it too.',
      },
    },
  },
  staff: {
    title: 'Invite a colleague',
    text: 'Every colleague signs in with their own mobile number and sees only what their role allows.',
    steps: {
      s1: {
        title: 'Write the invitation',
        text: 'Open “Invite a colleague” in the menu about colleagues. Write the name and the mobile number.',
      },
      s2: {
        title: 'Choose the role and the branch',
        text: 'A seller sees only their own work. A manager sees the work of everybody in the branch. When you are not sure, choose the smaller role; you can change it later.',
      },
      s3: {
        title: 'Tell them yourself',
        text: 'The program sends no text message. Ask your colleague to sign in with this number and to accept. The invitation stays open for 7 days.',
      },
      s4: {
        title: 'When somebody leaves',
        text: 'Close their access on their own page and give their tasks, conversations and customers to another colleague.',
      },
    },
  },
  approvals: {
    title: 'Approve the work of assistants',
    text: 'The assistants propose and you decide. In this version nothing is done without your approval.',
    steps: {
      s1: {
        title: 'See what is waiting',
        text: 'Go from “Today” to the work that waits for approval. Every proposal says what, for whom and why.',
      },
      s2: {
        title: 'Read the source and the result',
        text: 'The text or the change you see is exactly what will be done. If it is not right, edit it first.',
      },
      s3: {
        title: 'Approve or reject',
        text: 'Once you approve, it is done at once. A proposal whose time is over is put aside and never done.',
      },
      s4: {
        title: 'If it was a mistake',
        text: 'A task that nobody has touched can be taken back in the list of earlier decisions. To stop all assistants, use the page for limits.',
      },
    },
  },
  legal: {
    draft:
      'A draft. No lawyer has checked this text yet. It must be approved and completed before it is published.',
    toFill: 'The owner of the platform has to fill in what stands in square brackets.',
    privacy: {
      title: 'Privacy',
      parts: {
        s1: {
          title: 'Who we are',
          text: 'This program is offered by [legal name, registration number and address]. Contact about personal data: [email and phone].',
        },
        s2: {
          title: 'Whose data, and who is responsible',
          text: 'The data about customers that a business enters belongs to this business. We keep it only to offer the service and as the business wishes. We are responsible for the data of the accounts of the users.',
        },
        s3: {
          title: 'What is stored',
          text: 'The mobile number and name of a user, devices and times of sign-ins, details of the business, customers, conversations, files, tasks, deals and the log of what was done.',
        },
        s4: {
          title: 'What for',
          text: 'To run the program, for the security of accounts, for support and to repair errors. We do not sell the data of customers and give it to nobody for advertising.',
        },
        s5: {
          title: 'Who sees it',
          text: 'Each colleague only as far as their role goes. Our support sees the content of a business only when the owner allows it, for a limited time, and written in the log. Companies that run our infrastructure: [list, with the country of each].',
        },
        s6: {
          title: 'Assistants',
          text: 'In this version nothing is sent to a model outside. If this ever changes, the company, the country and the kind of data are written here first, and it can be turned off.',
        },
        s7: {
          title: 'How long',
          text: 'As long as the business uses the service. Automatic copies stay 7 to 30 days, depending on the plan, and a full export 24 hours. After a business is deleted, the encrypted backup of the whole service still holds it for [approved time, we propose 14 months].',
        },
        s8: {
          title: 'Your rights',
          text: 'An owner can get a full export, correct the data and ask to delete everything. It is deleted after 30 days and can be taken back until then. A customer of a business turns to that business.',
        },
        s9: {
          title: 'Cookies',
          text: 'Only the ones needed for the sign-in, the language and the look. There are none for advertising or tracking.',
        },
        s10: {
          title: 'If something goes wrong',
          text: 'If data of somebody is in danger, we tell the owner of the business within [approved time] what happened and what to do.',
        },
      },
    },
    terms: {
      title: 'Terms of use',
      parts: {
        s1: {
          title: 'The service',
          text: 'A program for customers, conversations and sales. This is a trial version. Parts of it may change or be away for a while.',
        },
        s2: {
          title: 'Your account',
          text: 'You look after your number, your password and your devices. Make a separate account for every person, and close the access of whoever leaves.',
        },
        s3: {
          title: 'What you enter',
          text: 'Enter only data that you may keep. Mass messages without consent, illegal content and attempts to see the data of others are forbidden.',
        },
        s4: {
          title: 'Proposals of assistants',
          text: 'A proposal can be wrong. You decide, and you are responsible for what you approve. Check the text and the receiver first.',
        },
        s5: {
          title: 'Price',
          text: 'The trial costs nothing. Prices, taxes, refunds and how early a new price is announced: [approved text].',
        },
        s6: {
          title: 'Availability',
          text: 'Goals for the availability of the service and for answers of support: [approved numbers]. The page about the state of the service shows how it is now.',
        },
        s7: {
          title: 'The end',
          text: 'You can get a full export and ask to delete the business at any time. If somebody breaks these terms, we tell them before we close the account, unless there is danger right now.',
        },
        s8: {
          title: 'Liability and law',
          text: 'The limits of liability of both sides, the law that applies and who decides a dispute: [text approved by a lawyer].',
        },
      },
    },
  },
} as const satisfies Shape<typeof fa>;
