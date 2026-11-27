import { describe, expect, it } from 'vitest';
import { parseSender } from '../../src/services/email.service';

describe('parseSender', () => {
  it('splits a display name and address', () => {
    expect(parseSender('WanderMatch <hello@example.com>')).toEqual({ name: 'WanderMatch', email: 'hello@example.com' });
    expect(parseSender('"Trip Team" <team@example.com>')).toEqual({ name: 'Trip Team', email: 'team@example.com' });
  });
  it('accepts a bare address and supplies a default name', () => {
    expect(parseSender('  hello@example.com ')).toEqual({ name: 'WanderMatch', email: 'hello@example.com' });
    expect(parseSender('<hello@example.com>')).toEqual({ name: 'WanderMatch', email: 'hello@example.com' });
  });
});
