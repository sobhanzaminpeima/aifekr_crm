'use client';

import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { ApprovalSlip } from '@/components/approval/approval-slip';
import { Button, ButtonLink } from '@/components/ui/button';
import { FileDrop } from '@/components/ui/file-drop';
import { Drawer } from '@/components/ui/overlay';
import { start } from '@/messages/preview';
import { fa } from '../../business/data';
import { hrefOf as businessHref } from '../../business/names';
import { Clock, fill } from '../../parts/text';
import type { Answers } from './setup';
import { Step } from '@/components/shell/step';

const text = start.setup.ready;
const MAX_FILE = 10 * 1024 * 1024;
const NOW = '10:05';

export function Ready({ answers, onBack }: { answers: Answers; onBack: () => void }) {
  const { name, industry, channels } = answers;
  const [decision, setDecision] = useState<{ yes: boolean; edited?: string }>();
  return (
    <Step moved title={fill(text.title, fa, { name })} text={fill(text.text, fa, { industry })}>
      <ApprovalSlip
        level={2}
        agent={{ name: text.agent, seal: 'setup' }}
        when={<Clock time={NOW} />}
        topic={text.topic}
        ask={text.ask}
        to={fill(text.to, fa, { name })}
        content={{ kind: 'message', text: decision?.edited ?? text.stages }}
        edit={{ kind: 'text', label: text.edit, value: text.stages }}
        why={fill(text.why, fa, { industry })}
        yes={text.yes}
        decision={
          decision && {
            yes: decision.yes,
            changed: decision.edited !== undefined,
            text: decision.yes ? text.done : text.rejected,
          }
        }
        onApprove={async (edited) => setDecision({ yes: true, edited })}
        onReject={async () => setDecision({ yes: false })}
        onUndo={async () => setDecision(undefined)}
      />
      <ul className="divide-y divide-border border-y border-border">
        <li className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
          <div className="min-w-0 flex-1 basis-60">
            <h2 className="text-md">{text.file}</h2>
            <p className="text-sm text-secondary">{text.fileText}</p>
          </div>
          <CustomerFile />
        </li>
        {channels.map((channel) => {
          const title = fill(text.connect, fa, {
            channel: start.setup.channels.options[channel],
          });
          return (
            <li
              key={channel}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4"
            >
              <div className="min-w-0 flex-1 basis-60">
                <h2 className="text-md">{title}</h2>
                <p className="text-sm text-secondary">{text.connectText}</p>
              </div>
              <Drawer
                title={title}
                trigger={
                  <Button aria-label={`${text.connectAct} ${title}`}>{text.connectAct}</Button>
                }
              >
                <ol className="grid list-[persian] gap-3 ps-5">
                  {text.connectSteps.map((one) => (
                    <li key={one}>{one}</li>
                  ))}
                </ol>
              </Drawer>
            </li>
          );
        })}
      </ul>
      <div className="grid justify-items-start gap-2">
        <div className="flex flex-wrap gap-3">
          <ButtonLink variant="primary" href={businessHref({ screen: 'home' })}>
            {text.go}
          </ButtonLink>
          <Button variant="quiet" onClick={onBack}>
            <ArrowRight aria-hidden className="ltr:-scale-x-100" />
            {start.setup.back}
          </Button>
        </div>
        <p className="text-sm text-secondary">{text.goNote}</p>
      </div>
    </Step>
  );
}

function CustomerFile() {
  const [files, setFiles] = useState<File[]>([]);
  return (
    <Drawer title={text.file} description={text.fileNote} trigger={<Button>{text.fileAct}</Button>}>
      <FileDrop
        name="customers"
        label={text.fileLabel}
        kinds={['sheet']}
        maxBytes={MAX_FILE}
        files={files}
        onChange={setFiles}
      />
      <p role="status" className="text-sm">
        {files.length > 0 && text.fileDone}
      </p>
    </Drawer>
  );
}
