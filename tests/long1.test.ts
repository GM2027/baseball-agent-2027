import { test } from 'vitest';
import { longRun } from './longRun';

test('3시즌 불변식 (normal)', () => longRun(1, 'normal'));
