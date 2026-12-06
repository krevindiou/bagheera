// Names for the AAGUIDs of the main passkey managers, from the community list
// github.com/passkeydeveloper/passkey-authenticator-aaguids. Many authenticators
// (iCloud Keychain among them) send an all-zero AAGUID unless attestation is
// requested, and those stay unnamed.
const AUTHENTICATOR_NAMES: Record<string, string> = {
  'd548826e-79b4-db40-a3d8-11116f7e8349': 'Bitwarden',
  'bada5566-a7aa-401f-bd96-45619a55120d': '1Password',
  '531126d6-e717-415c-9320-3d9aa6981239': 'Dashlane',
  '50726f74-6f6e-5061-7373-50726f746f6e': 'Proton Pass',
  'ea9b8d66-4d01-1d21-3ce4-b6b48cb575d4': 'Google Password Manager',
  'dd4ec289-e01d-41c9-bb89-70fa845d4bf2': 'iCloud Keychain',
  '08987058-cadc-4b81-b6e1-30de50dcbe96': 'Windows Hello',
  '9ddd1817-af5a-4672-a2b9-3e3dd95000a9': 'Windows Hello',
  '6028b017-b1d4-4c02-b4b3-afcdafc96bb2': 'Windows Hello',
  'fdb141b2-5d84-443e-8a35-4698c205a502': 'KeePassXC',
};

export function authenticatorName(aaguid: string): string | null {
  return Object.hasOwn(AUTHENTICATOR_NAMES, aaguid) ? AUTHENTICATOR_NAMES[aaguid] : null;
}
