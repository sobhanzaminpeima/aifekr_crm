import { Boxes } from '@/app/app/staff/place-fields';
import { Facts, PageHead } from '@/app/admin/(work)/businesses/parts/shared';
import { WorkForm } from '@/app/admin/(work)/businesses/parts/work-dialog';
import { Badge } from '@/components/ui/badge';
import { Section } from '@/components/ui/card';
import { Form, SubmitButton } from '@/components/ui/form';
import { TextField } from '@/components/ui/text-field';
import { Ltr } from '@/components/ui/values';
import { requireSignedIn } from '@/lib/accounts/server';
import { getT } from '@/lib/i18n/server';
import { formatPhone } from '@/lib/phone';
import { BRAND_JOURNEYS, EXAMPLE_COLOUR, proofLine, readBrand } from '@/lib/resellers/brand';
import { authorizePartner } from '@/lib/resellers/roles';
import { isolateLtr } from '@/lib/text/direction';
import { read } from '../../run';
import { brand as save, checkDomain, domain, removeDomain } from '../actions';
import { Missing, Proved } from '../parts';

const HERE = '/partner/brand';

export default async function BrandPage() {
  const found = await read(async (s) => {
    authorizePartner(s, 'brand.edit');
    return { house: s.house, brand: await readBrand(s) };
  });
  if (!found) return <Missing />;
  const { house, brand } = found;
  const { provedNow } = await requireSignedIn();
  const t = await getT();
  const off = brand?.careOff ?? [];
  const line = brand?.domain && brand.domainToken && proofLine(brand.domain, brand.domainToken);
  return (
    <div className="grid max-w-2xl min-w-0 gap-10">
      <PageHead title={t('partner.brand.title')} text={t('partner.brand.text')} />
      <WorkForm
        action={save}
        submit={t('partner.brand.save')}
        done={t('partner.brand.saved')}
        lists={['careOn']}
      >
        <TextField
          name="name"
          label={t('partner.brand.name')}
          defaultValue={brand?.name ?? house.name}
          maxLength={60}
          required
        />
        <TextField
          name="colour"
          kind="code"
          label={t('partner.brand.colour')}
          hint={t('partner.brand.colourHint', { example: isolateLtr(EXAMPLE_COLOUR) })}
          defaultValue={brand?.colour ?? ''}
          maxLength={7}
        />
        <TextField
          name="supportPhone"
          kind="phone"
          label={t('partner.brand.supportPhone')}
          defaultValue={brand?.supportPhone ? formatPhone(brand.supportPhone, t.locale) : ''}
          autoComplete="off"
        />
        <TextField
          name="supportEmail"
          kind="email"
          label={t('partner.brand.supportEmail')}
          defaultValue={brand?.supportEmail ?? ''}
          autoComplete="off"
        />
        <TextField
          name="chatLine"
          kind="url"
          label={t('partner.brand.chatLine')}
          hint={t('partner.brand.chatHint')}
          defaultValue={brand?.chatLine ?? ''}
        />
        <TextField
          name="senderLine"
          kind="code"
          label={t('partner.brand.senderLine')}
          hint={t('partner.brand.senderHint')}
          defaultValue={brand?.senderLine ?? ''}
        />
        <div className="grid gap-1">
          <Boxes
            name="careOn"
            label={t('partner.brand.care')}
            options={BRAND_JOURNEYS.map((value) => ({ value, label: t(`care.journeys.${value}`) }))}
            chosen={BRAND_JOURNEYS.filter((name) => !off.includes(name))}
          />
          <p className="text-sm text-secondary">{t('partner.brand.careText')}</p>
        </div>
      </WorkForm>

      <Section title={t('partner.brand.logo')} text={t('partner.brand.logoText')}>
        {null}
      </Section>

      <Section title={t('partner.brand.domainTitle')} text={t('partner.brand.domainText')}>
        {!brand ? (
          <p>{t('partner.brand.first')}</p>
        ) : (
          <div className="grid gap-6">
            {brand.domain && (
              <p className="flex flex-wrap items-center gap-3">
                <strong>
                  <Ltr>{brand.domain}</Ltr>
                </strong>
                <Badge tone={brand.domainProvedAt ? 'success' : 'warning'}>
                  {t(brand.domainProvedAt ? 'partner.brand.proved' : 'partner.brand.notProved')}
                </Badge>
              </p>
            )}
            {line && !brand.domainProvedAt && (
              <div className="grid gap-4 border-y border-border py-4">
                <h3 className="text-md">{t('partner.brand.lineTitle')}</h3>
                <Facts
                  rows={[
                    [t('partner.brand.lineType'), <Ltr key="t">{line.type}</Ltr>],
                    [t('partner.brand.lineName'), <Ltr key="n">{line.name}</Ltr>],
                    [t('partner.brand.lineValue'), <Ltr key="v">{line.value}</Ltr>],
                  ]}
                />
                <p className="text-sm text-secondary">{t('partner.brand.pointTo')}</p>
                <Form action={checkDomain}>
                  <div>
                    <SubmitButton variant="secondary">{t('partner.brand.check')}</SubmitButton>
                  </div>
                </Form>
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <Proved
                provedNow={provedNow}
                here={HERE}
                label={t(brand.domain ? 'partner.brand.changeDomain' : 'partner.brand.setDomain')}
                title={t(brand.domain ? 'partner.brand.changeDomain' : 'partner.brand.setDomain')}
                text={brand.domain ? t('partner.brand.changeText') : undefined}
                submit={t('partner.brand.setDomain')}
                done={t('partner.brand.domainSaved')}
                action={domain}
              >
                <TextField
                  name="domain"
                  kind="code"
                  label={t('partner.brand.domain')}
                  hint={t('partner.brand.domainHint', { example: isolateLtr('crm.example.ir') })}
                  maxLength={253}
                  autoComplete="off"
                  required
                />
              </Proved>
              {brand.domain && (
                <Proved
                  provedNow={provedNow}
                  here={HERE}
                  variant="quiet"
                  label={t('partner.brand.removeDomain')}
                  title={t('partner.brand.removeDomain')}
                  text={t('partner.brand.changeText')}
                  submit={t('partner.brand.removeDomain')}
                  done={t('partner.brand.domainRemoved')}
                  isDanger
                  action={removeDomain}
                />
              )}
            </div>
          </div>
        )}
      </Section>
    </div>
  );
}
