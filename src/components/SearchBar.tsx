import { useMemo, useState } from 'react';
import { MIN_FEE_SAMPLE, bucketOf, hardCostScore, monthlyHardCost } from '../scoring';
import { useSettings } from '../state/settings';
import type { CityData, Community } from '../types';

interface Props {
  data: CityData | null;
  onSelect: (c: Community) => void;
}

interface Hit {
  c: Community;
  score: number | null;
  rank: number;
}

export function SearchBar({ data, onSelect }: Props) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const { settings } = useSettings();

  const scoringReady = (data?.stats.withFees ?? 0) >= MIN_FEE_SAMPLE;

  const hits = useMemo<Hit[]>(() => {
    const kw = q.trim().toLowerCase();
    if (!kw || !data) return [];
    const list: Hit[] = [];
    for (const c of data.communities) {
      const name = c.name.toLowerCase();
      if (!name.includes(kw)) continue;
      const stats = data.stats;
      let score: number | null = null;
      if (
        scoringReady &&
        c.fees.propertyFee != null &&
        stats.p10 != null &&
        stats.p90 != null
      ) {
        const h = monthlyHardCost(c.fees, settings.areaSqm, settings.needParking);
        score = hardCostScore(h, stats.p10, stats.p90);
      }
      list.push({ c, score, rank: name.startsWith(kw) ? 0 : 1 });
    }
    list.sort((a, b) => a.rank - b.rank || a.c.name.length - b.c.name.length);
    return list.slice(0, 10);
  }, [q, data, settings.areaSqm, settings.needParking, scoringReady]);

  const choose = (c: Community) => {
    onSelect(c);
    setQ('');
    setOpen(false);
  };

  return (
    <div className="search">
      <input
        value={q}
        placeholder="搜索小区名（全成都）…"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && hits[0]) choose(hits[0].c);
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && q.trim() && (
        <ul className="search-results">
          {hits.length === 0 && <li className="empty">没有找到「{q.trim()}」</li>}
          {hits.map(({ c, score }) => (
            <li key={c.id}>
              <button type="button" onClick={() => choose(c)}>
                <span className={`pill ${score == null ? 'li-b-na' : `li-b-${bucketOf(score)}`}`}>
                  {score == null ? '—' : score.toFixed(1)}
                </span>
                <span className="name">{c.name}</span>
                <span className="dim">
                  {c.district ?? '成都'}
                  {c.builtYear ? ` · ${c.builtYear}年` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
