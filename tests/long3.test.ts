import { test } from 'vitest';
import { longRun } from './longRun';

test('3시즌 불변식 (easy)', () => longRun(3, 'easy', { origin: 'rookie', region: '부산', office: 1, philosophy: 'deal', capital: 10000, startClients: 3, startRep: 10 }));
