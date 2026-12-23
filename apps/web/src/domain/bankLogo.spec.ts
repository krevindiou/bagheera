import { describe, expect, it } from 'vitest';
import { bankInitials, containRect } from './bankLogo';

describe('containRect', () => {
  it('centers a wide image on a transparent square', () => {
    expect(containRect(256, 64, 128)).toEqual({ x: 0, y: 48, width: 128, height: 32 });
  });

  it('centers a tall image', () => {
    expect(containRect(64, 256, 128)).toEqual({ x: 48, y: 0, width: 32, height: 128 });
  });

  it('scales a small square image up to the box', () => {
    expect(containRect(16, 16, 128)).toEqual({ x: 0, y: 0, width: 128, height: 128 });
  });
});

describe('bankInitials', () => {
  it('takes the first letters of the first two words', () => {
    expect(bankInitials('Crédit Mutuel de Bretagne')).toBe('CM');
    expect(bankInitials('trade republic')).toBe('TR');
  });

  it('handles one word and extra spaces', () => {
    expect(bankInitials('  CIC ')).toBe('C');
  });
});
