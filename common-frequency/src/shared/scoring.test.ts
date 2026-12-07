import { describe, expect, it } from 'vitest';
import {
  callPoints,
  guessPoints,
  histogramBucket,
  psychicPointsForGuess,
  sideOfTarget,
  spinTarget,
} from './scoring';

describe('guessPoints', () => {
  it('awards 4 points inside the bullseye band', () => {
    expect(guessPoints(90, 90)).toBe(4);
    expect(guessPoints(90, 93.5)).toBe(4);
    expect(guessPoints(90, 86.5)).toBe(4);
  });

  it('awards 3 and 2 points in the flanking bands', () => {
    expect(guessPoints(90, 94)).toBe(3);
    expect(guessPoints(90, 79.5)).toBe(3);
    expect(guessPoints(90, 101)).toBe(2);
    expect(guessPoints(90, 72.5)).toBe(2);
  });

  it('awards nothing beyond the outer band', () => {
    expect(guessPoints(90, 108)).toBe(0);
    expect(guessPoints(0, 180)).toBe(0);
  });

  it('handles targets near the edges of the dial', () => {
    expect(guessPoints(0, 3)).toBe(4);
    expect(guessPoints(180, 172)).toBe(3);
  });
});

describe('psychicPointsForGuess', () => {
  it('rewards the psychic when a guess lands on frequency', () => {
    expect(psychicPointsForGuess(4)).toBe(1);
    expect(psychicPointsForGuess(2)).toBe(1);
    expect(psychicPointsForGuess(0)).toBe(0);
  });
});

describe('left/right call', () => {
  it('knows which side of the dial the target sits on', () => {
    expect(sideOfTarget(40, 90)).toBe('left');
    expect(sideOfTarget(140, 90)).toBe('right');
    expect(sideOfTarget(90, 90)).toBeNull();
  });

  it('scores one point for a correct call', () => {
    expect(callPoints(40, 90, 'left')).toBe(1);
    expect(callPoints(40, 90, 'right')).toBe(0);
  });

  it('never scores when the dial sits in the bullseye', () => {
    expect(callPoints(91, 90, 'right')).toBe(0);
  });
});

describe('dial helpers', () => {
  it('buckets values into 5 degree slots', () => {
    expect(histogramBucket(0)).toBe(0);
    expect(histogramBucket(4.9)).toBe(0);
    expect(histogramBucket(5)).toBe(1);
    expect(histogramBucket(180)).toBe(35);
  });

  it('spins targets across the whole dial', () => {
    expect(spinTarget(0)).toBe(0);
    expect(spinTarget(1)).toBe(180);
    expect(spinTarget(0.5)).toBe(90);
  });
});
