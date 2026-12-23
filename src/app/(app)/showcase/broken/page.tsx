import { requireShowcase } from '../rule';

/** Always fails, so that people and tests can see the error page. */
export default function BrokenPage(): never {
  requireShowcase();
  throw new Error('This page fails on purpose.');
}
