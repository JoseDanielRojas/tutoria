/**
 * Whether the browser has a camera (M03-R04): a desktop without one gets only "Galería" and
 * "PDF". Listing devices needs no permission; labels stay empty until one is granted.
 */
export async function hasCamera(): Promise<boolean> {
  try {
    const devices = (await globalThis.navigator?.mediaDevices?.enumerateDevices?.()) ?? [];
    return devices.some((device) => device.kind === 'videoinput');
  } catch {
    return false;
  }
}
