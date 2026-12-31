import type { NavigateFunction } from 'react-router-dom';
/** Lets toasts and other non-page code navigate without a reload. */
export const nav: { go: NavigateFunction } = { go: () => undefined };
