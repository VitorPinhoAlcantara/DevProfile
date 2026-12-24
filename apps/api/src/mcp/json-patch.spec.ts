import { applyPatch, PatchError } from './json-patch.js';

const document = { name: 'a', items: [{ id: 1 }, { id: 2 }] };

describe('applyPatch', () => {
  it('replaces, inserts, appends and removes without touching the original', () => {
    const result = applyPatch(document, [
      { op: 'replace', path: '/name', value: 'b' },
      { op: 'add', path: '/items/0', value: { id: 0 } },
      { op: 'add', path: '/items/-', value: { id: 3 } },
      { op: 'remove', path: '/items/1' },
    ]);

    expect(result).toEqual({
      name: 'b',
      items: [{ id: 0 }, { id: 2 }, { id: 3 }],
    });
    expect(document.items).toHaveLength(2);
  });

  it.each([
    '/missing',
    '/items/2',
    '/items/-',
    '/items/x',
    '/items/0/id/deep',
    '/__proto__/polluted',
    '/constructor/prototype/polluted',
  ])('refuses the unknown path %s', (path) => {
    expect(() =>
      applyPatch(document, [{ op: 'replace', path, value: 1 }]),
    ).toThrow(PatchError);
  });
});
