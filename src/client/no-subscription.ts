export function noop(): void {}

export function noSubscription(): () => void {
  return noop;
}

export function noSnapshot(): null {
  return null;
}
