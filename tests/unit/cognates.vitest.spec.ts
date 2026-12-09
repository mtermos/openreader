import { describe, expect, test } from 'vitest';
import { cognate } from '@/lib/shared/cognates';

describe('cognates', () => {
  test('marks a shared sense and leaves a false friend alone', () => {
    expect(cognate('important')?.sense).toBe('Important');
    expect(cognate('problème')?.sense).toBe('A problem');
    expect(cognate('actuellement')).toBeNull();
    expect(cognate('chair')).toBeNull();
    expect(cognate('window')).toBeNull();
  });
});
