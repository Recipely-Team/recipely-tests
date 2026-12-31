import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** The installed app under test. */
export const APP_ID = process.env.APP_ID ?? 'com.recipely.app';
const SCHEME = process.env.APP_SCHEME ?? 'recipely';
const ADB = process.env.ADB ?? path.join(process.env.ANDROID_HOME ?? path.join(process.env.HOME ?? '', 'Library/Android/sdk'), 'platform-tools/adb');

/**
 * What the system log says when the app broke. The second line is React Native giving up on
 * every screen at once while the process lives on: nothing crashes, the window is just white.
 */
const BROKEN = /FATAL EXCEPTION|handleHostException|Invalid accessibility role|ANR in|Fatal signal|already has a parent/;

const adb = (...args: string[]): Buffer => execFileSync(ADB, args, { maxBuffer: 64 * 1024 * 1024 });
const shell = (...args: string[]): string => adb('shell', ...args).toString().trim();

/** `pidof` exits with 1 when nothing runs, which is an answer here and not an error. */
export const processId = (): string => {
  try {
    return shell('pidof', APP_ID);
  } catch {
    return '';
  }
};

export const hasDevice = (): boolean => {
  try {
    return adb('get-state').toString().trim() === 'device';
  } catch {
    return false;
  }
};

export const clearLog = (): void => void adb('logcat', '-c');

export const brokenLines = (): string[] =>
  adb('logcat', '-d', '-v', 'brief', '*:W').toString().split('\n').filter((line) => BROKEN.test(line)).slice(0, 5);

/** Opens a path of the app the way a tapped link does. */
export const openPath = (route: string): void =>
  void shell('am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', `'${SCHEME}://${route.replace(/^\//, '')}'`, APP_ID);

/** Puts a file where the phone's pickers find it, as the newest one there. */
export const pushFile = (file: string, folder: string): void => {
  const target = `/sdcard/${folder}/${path.basename(file)}`;
  adb('push', file, target);
  shell('touch', target);
  shell('am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', `file://${target}`);
};

export const setNetwork = (isOn: boolean): void => {
  for (const radio of ['wifi', 'data']) shell('svc', radio, isOn ? 'enable' : 'disable');
};

/** The phone's own "Remove animations": the chef stands still, and a flow beside it takes one minute instead of six. */
export const setAnimations = (isOn: boolean): void => {
  for (const scale of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'])
    shell('settings', 'put', 'global', scale, isOn ? '1' : '0');
};

/** Two flicks up, so the rows below the fold are drawn too. */
export const scrollDown = (): void => {
  for (let flick = 0; flick < 2; flick += 1) shell('input', 'swipe', '500', '1500', '500', '500', '120');
};

/** Saves what is on the screen and answers how much there is to compress: a blank one is nearly nothing. */
export const screenshot = (file: string): number => {
  const png = adb('exec-out', 'screencap', '-p');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, png);
  return png.length;
};

/** The words on the screen, as a screen reader gets them; empty while an animation never lets it settle. */
export const wordsOnScreen = (): string => {
  try {
    shell('uiautomator', 'dump', '/sdcard/tour.xml');
    return [...shell('cat', '/sdcard/tour.xml').matchAll(/(?:text|content-desc)="([^"]+)"/g)].map((match) => match[1]).join(' | ');
  } catch {
    return '';
  }
};
