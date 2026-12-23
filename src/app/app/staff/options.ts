import type { Translate } from '@/lib/i18n/translate';
import type { Choices } from '@/lib/staff/people';
import type { FullPlace } from '@/lib/staff/place';
import type { PlaceNow, PlaceOptions } from './place-fields';

/** The choices of <PlaceFields> in words. */
export const optionsFor = (t: Translate, choices: Choices): PlaceOptions => ({
  roles: [
    ...choices.fixed.map((role) => ({
      value: role as string,
      label: t(`roles.${role}`),
      detail: t(`staff.sees.${role}`),
    })),
    ...choices.custom.map(({ id, name }) => ({
      value: `custom:${id}`,
      label: name,
      detail: t('staff.sees.custom'),
    })),
  ],
  branches: choices.branches,
  allBranches: choices.allBranches,
  allRecords: choices.allRecords,
});

export const placeNow = ({ role, customRoleId, branches, ownOnly }: FullPlace): PlaceNow => ({
  role: customRoleId ? `custom:${customRoleId}` : role,
  branches,
  ownOnly,
});
