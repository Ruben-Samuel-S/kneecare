/**
 * Live actions for screens in the main bundle (Home): they load the live engine (sources,
 * analysis, recorder) on first use, so the first page stays small.
 */
export async function startDemo(): Promise<void> {
  const { liveHub } = await import('./liveHub');
  await liveHub.startDemo();
}

export async function disconnectLive(): Promise<void> {
  const { liveHub } = await import('./liveHub');
  await liveHub.disconnect();
}

/** Pair a brace over Web Bluetooth (call from a click: the chooser needs the gesture). */
export async function connectBrace(): Promise<boolean> {
  const { liveHub } = await import('./liveHub');
  return liveHub.connectBrace();
}

export async function reconnectLive(): Promise<void> {
  const { liveHub } = await import('./liveHub');
  await liveHub.reconnect();
}

/** Load the live engine ahead of time (so a later click starts at once). */
export function preloadLive(): void {
  void import('./liveHub');
}
