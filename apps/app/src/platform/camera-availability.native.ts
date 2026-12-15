/** Phones and tablets have a camera; a denied permission is handled by the camera screen. */
export async function hasCamera(): Promise<boolean> {
  return true;
}
