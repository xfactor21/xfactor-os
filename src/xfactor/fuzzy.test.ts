import { describe, expect, it } from 'vitest';
import { fuzzyRank, fuzzyScore } from './fuzzy';

const items = [
  { id: '1', name: 'Monster X' },
  { id: '2', name: 'Design Lab' },
  { id: '3', name: 'Supplier Calls' },
  { id: '4', name: 'Mx Studio' },
  { id: '5', name: 'Audio Vault' },
];

describe('fuzzyScore', () => {
  it('matches a 3-letter subsequence', () => {
    expect(fuzzyScore('mnx', 'Monster X')).not.toBeNull();
    expect(fuzzyScore('dsl', 'Design Lab')).not.toBeNull();
    expect(fuzzyScore('xyz', 'Monster X')).toBeNull();
  });

  it('scores prefix and boundary matches above scattered ones', () => {
    const prefix = fuzzyScore('mon', 'Monster X')!.score;
    const scattered = fuzzyScore('mon', 'Mx Studio')?.score ?? -1;
    expect(prefix).toBeGreaterThan(scattered);
    const exact = fuzzyScore('monster x', 'Monster X')!.score;
    expect(exact).toBeGreaterThan(prefix);
  });

  it('returns matched indexes for highlighting', () => {
    const hit = fuzzyScore('mx', 'Monster X')!;
    expect(hit.matchedIndexes).toEqual([0, 8]);
  });

  it('empty query scores zero without matching everything', () => {
    expect(fuzzyScore('', 'Monster X')).toEqual({ score: 0, matchedIndexes: [] });
    expect(fuzzyRank('', items, i => i.name)).toEqual([]);
  });
});

describe('fuzzyRank determinism', () => {
  it('ranks the intended incident first for subsequence queries', () => {
    const hits = fuzzyRank('mnx', items, i => i.name);
    expect(hits[0].item.id).toBe('1');
    const dsl = fuzzyRank('dsl', items, i => i.name);
    expect(dsl[0].item.id).toBe('2');
  });

  it('is deterministic: same input, same order, every run', () => {
    const run = () => fuzzyRank('s', items, i => i.name).map(h => h.item.id);
    expect(run()).toEqual(run());
    const shuffled = [...items].reverse();
    const fromShuffled = fuzzyRank('s', shuffled, i => i.name).map(h => h.item.id);
    expect(fromShuffled).toEqual(run());
  });

  it('breaks score ties by shorter label, then label, then id', () => {
    const tied = [
      { id: 'b', name: 'Same' },
      { id: 'a', name: 'Same' },
      { id: 'c', name: 'Same Longer' },
    ];
    const hits = fuzzyRank('same', tied, i => i.name);
    expect(hits.map(h => h.item.id)).toEqual(['a', 'b', 'c']);
  });

  it('secondary text matches at a penalty and never beats a label match', () => {
    const withTags = [
      { id: '1', name: 'Alpha', tags: 'audio production' },
      { id: '2', name: 'Audio Vault', tags: 'files' },
    ];
    const hits = fuzzyRank('audio', withTags, i => i.name, i => i.tags);
    expect(hits.map(h => h.item.id)).toEqual(['2', '1']);
  });

  it('respects the limit', () => {
    expect(fuzzyRank('s', items, i => i.name, undefined, 2)).toHaveLength(2);
  });
});
