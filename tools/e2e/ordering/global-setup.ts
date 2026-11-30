// Starts the ordering e2e's stack once for every spec (stack.ts) and gives Playwright its stop as the teardown.
import { startOrderingStack } from './stack.ts';

export default async function globalSetup(): Promise<() => Promise<void>> {
  return startOrderingStack();
}
