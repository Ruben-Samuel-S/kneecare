/** Web Bluetooth is only in Chromium browsers (Chrome, Edge, Opera, Android Chrome). */
export function isWebBluetoothSupported(
  nav: Navigator | undefined = globalThis.navigator,
): boolean {
  return !!nav && 'bluetooth' in nav && !!(nav as Navigator & { bluetooth?: unknown }).bluetooth;
}
