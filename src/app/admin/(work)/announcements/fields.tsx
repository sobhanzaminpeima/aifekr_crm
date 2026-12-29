import { Boxes } from '@/app/app/staff/place-fields';
import { Checkbox } from '@/components/ui/choice';
import { DateField } from '@/components/ui/date/date-field';
import { SelectField, TextArea, TextField } from '@/components/ui/text-field';
import type { Translate } from '@/lib/i18n/translate';
import { ANNOUNCEMENT_KINDS, type AnnouncementPage } from '@/lib/platform/product/announcements';
import { localDigits } from '@/lib/text/digits';
import { wallClock } from '@/lib/time';
import { ADMIN_ZONE, planName } from '../businesses/parts/shared';

type AnnouncementFieldsProps = {
  t: Translate;
  plans: AnnouncementPage['plans'];
  now?: AnnouncementPage;
};

export function AnnouncementFields({ t, plans, now }: AnnouncementFieldsProps) {
  const begins = now && wallClock(now.startsAt, ADMIN_ZONE);
  const ends = now?.endsAt ? wallClock(now.endsAt, ADMIN_ZONE) : undefined;
  const time = (name: 'startTime' | 'endTime', value?: string) => (
    <TextField
      name={name}
      kind="code"
      label={t(`platformBusiness.announce.${name}`)}
      hint={t(`platformBusiness.announce.${name}Hint`)}
      defaultValue={value && localDigits(value, t.locale)}
      autoComplete="off"
    />
  );
  return (
    <>
      <SelectField
        name="kind"
        label={t('platformBusiness.announce.kind')}
        defaultValue={now?.kind ?? 'news'}
        options={ANNOUNCEMENT_KINDS.map((value) => ({
          value,
          label: t(`platformBusiness.announce.kinds.${value}`),
        }))}
        required
      />
      <TextField
        name="titleFa"
        label={t('platformBusiness.announce.titleFa')}
        defaultValue={now?.titleFa}
        maxLength={100}
        autoComplete="off"
        required
      />
      <TextArea
        name="textFa"
        label={t('platformBusiness.announce.textFa')}
        defaultValue={now?.textFa}
        dir="rtl"
        maxLength={500}
        rows={3}
        required
      />
      <TextField
        name="titleEn"
        label={t('platformBusiness.announce.titleEn')}
        defaultValue={now?.titleEn}
        kind="code"
        maxLength={100}
        autoComplete="off"
        required
      />
      <TextArea
        name="textEn"
        label={t('platformBusiness.announce.textEn')}
        defaultValue={now?.textEn}
        dir="ltr"
        maxLength={500}
        rows={3}
        required
      />
      <Boxes
        name="regions"
        label={t('platformBusiness.announce.regions')}
        chosen={now?.regions ?? []}
        options={(['iran', 'international'] as const).map((value) => ({
          value,
          label: t(`business.regions.${value}`),
        }))}
      />
      <Boxes
        name="planIds"
        label={t('platformBusiness.announce.plans')}
        chosen={now?.planIds ?? []}
        options={plans.map((plan) => ({ value: plan.id, label: planName(t, plan) }))}
      />
      <Checkbox
        name="ownersOnly"
        label={t('platformBusiness.announce.ownersOnly')}
        defaultChecked={now?.ownersOnly}
      />
      <Checkbox
        name="toResellers"
        label={t('platformBusiness.announce.toResellers')}
        defaultChecked={now?.toResellers}
      />
      <DateField
        name="startDay"
        label={t('platformBusiness.announce.startDay')}
        hint={t('platformBusiness.announce.startHint')}
        zone={ADMIN_ZONE}
        defaultValue={begins?.day}
      />
      {time('startTime', begins?.time)}
      <DateField
        name="endDay"
        label={t('platformBusiness.announce.endDay')}
        hint={t('platformBusiness.announce.endHint')}
        zone={ADMIN_ZONE}
        defaultValue={ends?.day}
      />
      {time('endTime', ends?.time)}
    </>
  );
}
