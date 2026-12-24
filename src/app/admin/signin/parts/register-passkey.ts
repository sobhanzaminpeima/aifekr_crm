import {
  browserSupportsWebAuthn,
  startRegistration,
  WebAuthnError,
  type PublicKeyCredentialCreationOptionsJSON,
} from '@simplewebauthn/browser';

export type RegisterTexts = Record<'exists' | 'cancelled' | 'unsupported', string>;

/** Asks the device for a new passkey. A text says why there is none. */
export async function registerPasskey(
  ask: () => Promise<{ message?: string; options?: PublicKeyCredentialCreationOptionsJSON }>,
  texts: RegisterTexts,
): Promise<{ problem: string } | { answer: unknown }> {
  if (!browserSupportsWebAuthn()) return { problem: texts.unsupported };
  const { options, message } = await ask();
  if (!options) return { problem: message ?? texts.cancelled };
  try {
    return { answer: await startRegistration({ optionsJSON: options }) };
  } catch (error) {
    if (
      error instanceof WebAuthnError &&
      error.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED'
    ) {
      return { problem: texts.exists };
    }
    if (error instanceof WebAuthnError || error instanceof DOMException) {
      return { problem: texts.cancelled };
    }
    throw error;
  }
}
