const TASK_PATH = /\/tasks\/(\d+)(?:\/|$)/;

export function parseTaskId(href: string): string | null {
  try {
    const url = new URL(href, "https://runrun.it");
    const match = url.pathname.match(TASK_PATH);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function currentPageHref(): string {
  try {
    return window.top?.location.href ?? window.location.href;
  } catch {
    return window.location.href;
  }
}

export function currentTaskId(): string | null {
  return parseTaskId(currentPageHref());
}
