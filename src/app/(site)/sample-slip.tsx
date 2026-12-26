'use client';

import { useState } from 'react';
import { ApprovalSlip } from '@/components/approval/approval-slip';

type Texts = Record<
  'agent' | 'when' | 'topic' | 'ask' | 'text' | 'edit' | 'why' | 'yes' | 'done' | 'refused',
  string
>;

/** The same slip as in the program, with an invented customer. Nothing leaves the page. */
export function SampleSlip({ texts }: { texts: Texts }) {
  const [said, setSaid] = useState<boolean>();
  return (
    <ApprovalSlip
      agent={{ name: texts.agent, seal: 'followup' }}
      when={texts.when}
      topic={texts.topic}
      ask={texts.ask}
      content={{ kind: 'message', text: texts.text }}
      edit={{ label: texts.edit, value: texts.text, kind: 'text' }}
      why={texts.why}
      yes={texts.yes}
      decision={
        said === undefined ? undefined : { yes: said, text: said ? texts.done : texts.refused }
      }
      onApprove={async () => setSaid(true)}
      onReject={async () => setSaid(false)}
      onUndo={async () => setSaid(undefined)}
    />
  );
}
