const toasts: string[] = [];

export function recordToast(message: string): void {
  toasts.push(message);
}

export function collectToasts(): string[] {
  return toasts.slice();
}
