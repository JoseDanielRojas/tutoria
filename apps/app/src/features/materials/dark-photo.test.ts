import { isDarkFromExif, meanLuminance } from './dark-photo';

describe('M03-R05 dark-photo check', () => {
  it('reads the iOS brightness value', () => {
    expect(isDarkFromExif({ BrightnessValue: -2.4 })).toBe(true);
    expect(isDarkFromExif({ BrightnessValue: 2.1 })).toBe(false);
  });

  it('reads the Android exposure time and ISO', () => {
    expect(isDarkFromExif({ ExposureTime: 1 / 10, ISOSpeedRatings: [1600] })).toBe(true);
    expect(isDarkFromExif({ ExposureTime: 1 / 120, ISOSpeedRatings: 200 })).toBe(false);
    expect(isDarkFromExif({ ExposureTime: 0.25, PhotographicSensitivity: 400 })).toBe(true);
  });

  it('cannot tell without exposure data, so no warning', () => {
    expect(isDarkFromExif(undefined)).toBeNull();
    expect(isDarkFromExif({})).toBeNull();
    expect(isDarkFromExif({ BrightnessValue: 'n/a' })).toBeNull();
  });

  it('averages the luminance of RGBA pixels', () => {
    expect(meanLuminance([255, 255, 255, 255, 0, 0, 0, 255])).toBeCloseTo(127.5);
    expect(meanLuminance([])).toBe(255);
  });
});
