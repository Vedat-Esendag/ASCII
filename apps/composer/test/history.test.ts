import { describe, expect, it } from 'vitest';
import { History } from '../src/history';

describe('History', () => {
  it('goes back and forward', () => {
    const h = new History('a');
    h.push('b');
    h.push('c');
    expect(h.undo() && h.present).toBe('b');
    expect(h.undo() && h.present).toBe('a');
    expect(h.undo()).toBe(false);
    expect(h.redo() && h.present).toBe('b');
    expect([h.canUndo, h.canRedo]).toEqual([true, true]);
  });

  it('forgets what was undone after a new change', () => {
    const h = new History('a');
    h.push('b');
    h.undo();
    h.push('c');
    expect(h.canRedo).toBe(false);
    h.undo();
    expect(h.present).toBe('a');
  });

  it('counts a run of changes with one key as one step', () => {
    const h = new History(0);
    for (let i = 1; i <= 5; i++) h.push(i, 'slider');
    h.settle();
    h.push(6, 'slider');
    h.undo();
    expect(h.present).toBe(5);
    h.undo();
    expect(h.present).toBe(0);
  });

  it('starts a new step after an undo, even with the same key', () => {
    const h = new History(0);
    h.push(1, 'slider');
    h.undo();
    h.push(2, 'slider');
    h.undo();
    expect(h.present).toBe(0);
  });

  it('replaces the present without a step', () => {
    const h = new History('a');
    h.push('b');
    h.replace('b, selected');
    h.undo();
    expect(h.present).toBe('a');
  });

  it('takes a step back for good', () => {
    const h = new History('a');
    h.push('b');
    h.push('meant to be a pinch');
    h.drop();
    expect([h.present, h.canUndo, h.canRedo]).toEqual(['b', true, false]);
    h.drop();
    h.drop();
    expect(h.present).toBe('a');
  });

  it('keeps a limited number of steps', () => {
    const h = new History(0, 3);
    for (let i = 1; i <= 10; i++) h.push(i);
    while (h.undo());
    expect(h.present).toBe(7);
  });

  it('can start over', () => {
    const h = new History('a');
    h.push('b');
    h.reset('new');
    expect([h.present, h.canUndo, h.canRedo]).toEqual(['new', false, false]);
  });
});
