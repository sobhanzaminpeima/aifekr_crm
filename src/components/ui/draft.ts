/**
 * Keeps what was typed when the page reloads or the internet drops. It lives in sessionStorage: only
 * this tab, gone when the tab is closed, because it may contain data of customers. Passwords, files
 * and one-time codes are never kept. A choice in a ComboboxField is not kept either.
 */
type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const storageKey = (name: string) => `crm-draft:${name}`;

const controlsOf = (form: HTMLFormElement): Control[] =>
  [...form.elements].filter(
    (element): element is Control =>
      (element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement) &&
      element.name !== '' &&
      !['password', 'file', 'hidden', 'submit'].includes(element.type) &&
      element.autocomplete !== 'one-time-code' &&
      element.getAttribute('aria-hidden') !== 'true',
  );

const isChoice = (control: Control): control is HTMLInputElement =>
  control.type === 'checkbox' || control.type === 'radio';

/** One name can have several choices, so a choice is known by its name and value. */
const idOf = (control: Control) =>
  isChoice(control) ? `${control.name}=${control.value}` : control.name;

// Storage can be full or forbidden. Then there is no draft, and the form still works.
const quietly = <Result>(work: () => Result): Result | undefined => {
  try {
    return work();
  } catch {
    return undefined;
  }
};

export function saveDraft(name: string, form: HTMLFormElement) {
  const values = controlsOf(form).map((control) => [
    idOf(control),
    isChoice(control) ? control.checked : control.value,
  ]);
  quietly(() =>
    sessionStorage.setItem(storageKey(name), JSON.stringify(Object.fromEntries(values))),
  );
}

export function restoreDraft(name: string, form: HTMLFormElement) {
  const saved = quietly(
    () => JSON.parse(sessionStorage.getItem(storageKey(name)) ?? '{}') as Record<string, unknown>,
  );
  for (const control of controlsOf(form)) {
    const value = saved?.[idOf(control)];
    if (isChoice(control) && typeof value === 'boolean') control.checked = value;
    else if (!isChoice(control) && typeof value === 'string') control.value = value;
  }
}

/** At the sign-out: the next person of this tab must not find what was typed. */
export const dropAllDrafts = () =>
  quietly(() => {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(storageKey(''))) sessionStorage.removeItem(key);
    }
  });

export const dropDraft = (name: string) =>
  quietly(() => sessionStorage.removeItem(storageKey(name)));
