import { test } from 'vitest';
import { longRun } from './longRun';

test('3시즌 불변식 (hard)', () => longRun(2, 'hard'));
