import { test } from 'vitest';
import { longRun } from './longRun';

test('3시즌 불변식 (easy)', () => longRun(3, 'easy', { origin: 'rookie', region: '부산', logo: 'arden' }));
