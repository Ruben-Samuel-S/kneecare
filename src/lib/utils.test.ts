import { cn } from './utils';

describe('cn', () => {
  it('merges conflicting Tailwind classes, last wins', () => {
    expect(cn('p-2 text-sm', 'p-4')).toBe('text-sm p-4');
  });

  it('drops falsy values', () => {
    expect(cn('a', false, undefined, 'b')).toBe('a b');
  });
});
