import { useCallback, useEffect, useState } from 'react';

type Participant = { id: number | null; name: string; score: number | null };
type FifaMatch = {
  id: number | null;
  name: string;
  status: string;
  scheduledAt: string | null;
  league: string | null;
  serie: string | null;
  tournament: string | null;
  videogame: string;
  opponents: Participant[];
  winner: string | null;
  detailedStats: boolean;
  source: string;
};
type Mode = 'upcoming' | 'running' | 'past';

const modeLabels: Record<Mode, string> = {
  upcoming: 'À venir',
  running: 'En direct',
  past: 'Terminés'
};

function dateLabel(value: string | null): string {
  if (!value) return 'Date non communiquée';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date non communiquée';
  return date.toLocaleString('fr-FR', {
    timeZone: 'Africa/Ouagadougou',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  }) + ' (Ouagadougou)';
}

export function FifaEsportsPanel() {
  const [mode, setMode] = useState<Mode>('upcoming');
  const [matches, setMatches] = useState<FifaMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [lastUpdated, setLastUpdated] = useState('');
  const [nextPage, setNextPage] = useState(2);
  const [hasMore, setHasMore] = useState(false);

  const load = useCallback(async (selected: Mode = mode, page = 1, append = false) => {
    setLoading(true);
    if (!append) setError('');
    try {
      const diagnosticResponse = await fetch('/api/fifa/diagnostic', { headers: { Accept: 'application/json' } });
      const diagnostic = await diagnosticResponse.json().catch(() => null);
      if (diagnostic && typeof diagnostic.keyConfigured === 'boolean') setConfigured(diagnostic.keyConfigured);
      const response = await fetch(`/api/fifa/matches/${selected}?per_page=10&page=${page}`, {
        headers: { Accept: 'application/json' }
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data || data.success !== true) {
        if (!append) setMatches([]);
        setError(data?.message || `Impossible de récupérer les données PandaScore (HTTP ${response.status}).`);
        setNote(data?.note || '');
        return;
      }
      const incoming: FifaMatch[] = Array.isArray(data.matches) ? data.matches : [];
      setMatches((previous) => {
        const merged = append ? [...previous, ...incoming] : incoming;
        const seen = new Set<string>();
        return merged.filter((match) => {
          const key = String(match.id ?? `${match.name}|${match.scheduledAt ?? ''}`);
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
      });
      setHasMore(data.hasMore === true);
      setNextPage(page + 1);
      setNote(data.note || '');
      setLastUpdated(data.fetchedAt || '');
    } catch {
      if (!append) setMatches([]);
      setError('Connexion au serveur impossible. Réessayez lorsque le serveur est disponible.');
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => { setMatches([]); setNextPage(2); setHasMore(false); void load(mode, 1, false); }, [mode, load]);

  return (
    <section className="p-3.5 space-y-3.5 text-white">
      <div className="rounded-2xl border border-[#5b4716] bg-gradient-to-br from-[#17140d] to-[#101014] p-4">
        <div className="flex items-center gap-2 text-[#f5d77f] text-xs font-black uppercase tracking-wider">
          <span className="rounded-lg bg-[#d4af37]/15 px-2 py-1">EA</span>
          FIFA ESPORTS • EA SPORTS FC
        </div>
        <h2 className="mt-2 text-lg font-black">Rencontres officielles</h2>
        <p className="mt-1 text-xs leading-relaxed text-gray-300">
          Flux PandaScore côté serveur. Seuls les matchs réellement retournés par le fournisseur sont affichés.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px]">
          <span className={configured ? 'rounded-full border border-emerald-700 bg-emerald-950 px-2 py-1 text-emerald-300' : 'rounded-full border border-amber-700 bg-amber-950 px-2 py-1 text-amber-200'}>
            {configured === null ? 'Clé serveur : vérification' : configured ? 'Clé serveur détectée' : 'Clé serveur absente'}
          </span>
          <span className="rounded-full border border-[#40351b] px-2 py-1 text-gray-400">Source : PandaScore</span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {(['upcoming', 'running', 'past'] as Mode[]).map((item) => (
          <button key={item} type="button" onClick={() => setMode(item)}
            className={mode === item ? 'rounded-xl bg-[#d4af37] px-2 py-2.5 text-xs font-black text-black' : 'rounded-xl border border-[#30291a] bg-[#17171d] px-2 py-2.5 text-xs font-bold text-gray-300'}>
            {modeLabels[item]}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-gray-300">{matches.length} rencontre(s) retournée(s)</p>
        <button type="button" onClick={() => { setNextPage(2); setHasMore(false); void load(mode, 1, false); }} disabled={loading}
          className="rounded-lg border border-[#8a6c20] px-3 py-2 text-xs font-bold text-[#f5d77f] disabled:opacity-50">
          {loading ? 'Actualisation…' : 'Actualiser'}
        </button>
      </div>

      {loading && <div className="rounded-xl border border-[#29251b] bg-[#141419] p-4 text-center text-xs text-gray-300">Chargement des données PandaScore…</div>}
      {!loading && error && (
        <div className="rounded-xl border border-amber-800/70 bg-amber-950/30 p-4">
          <p className="text-sm font-bold text-amber-200">Données indisponibles</p>
          <p className="mt-1 text-xs leading-relaxed text-gray-300">{error}</p>
          {note && <p className="mt-2 text-[11px] text-gray-400">{note}</p>}
        </div>
      )}
      {!loading && !error && matches.length === 0 && (
        <div className="rounded-xl border border-[#29251b] bg-[#141419] p-4 text-center">
          <p className="text-sm font-bold text-gray-200">Aucune rencontre disponible</p>
          <p className="mt-1 text-xs text-gray-400">PandaScore n'a retourné aucun match pour cette catégorie. Aucun match fictif n'est ajouté.</p>
        </div>
      )}
      {!loading && !error && matches.map((match) => (
        <article key={String(match.id)} className="rounded-xl border border-[#30291a] bg-[#141419] p-3.5">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wide text-[#d4af37]">{match.league || match.tournament || 'Compétition non précisée'}</span>
            <span className="rounded-md bg-[#24232a] px-2 py-1 text-[9px] font-bold text-gray-300">{match.status || modeLabels[mode]}</span>
          </div>
          <p className="mt-2 text-[10px] text-gray-400">{dateLabel(match.scheduledAt)}</p>
          <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="min-w-0 text-sm font-bold">{match.opponents?.[0]?.name || 'Participant à confirmer'}</div>
            <div className="rounded-lg border border-[#453719] px-2 py-1 text-xs font-black text-[#f5d77f]">
              {match.opponents?.[0]?.score ?? '–'} : {match.opponents?.[1]?.score ?? '–'}
            </div>
            <div className="min-w-0 text-right text-sm font-bold">{match.opponents?.[1]?.name || 'Participant à confirmer'}</div>
          </div>
          {(match.serie || match.tournament) && <p className="mt-2 text-[10px] text-gray-500">{[match.serie, match.tournament].filter(Boolean).join(' • ')}</p>}
          {match.winner && <p className="mt-2 text-[10px] text-emerald-300">Vainqueur communiqué : {match.winner}</p>}
          <p className="mt-2 border-t border-[#28251d] pt-2 text-[9px] text-gray-500">Données PandaScore • Statistiques détaillées : {match.detailedStats ? 'disponibles selon le match' : 'non communiquées'}</p>
        </article>
      ))}
      {hasMore && !error && <button type="button" onClick={() => void load(mode, nextPage, true)} disabled={loading}
        className="w-full rounded-xl border border-[#8a6c20] px-3 py-3 text-xs font-black text-[#f5d77f] disabled:opacity-50">
        {loading ? 'Chargement…' : 'Charger les rencontres suivantes'}
      </button>}
      {!hasMore && matches.length > 0 && <p className="text-center text-[10px] text-gray-500">Fin des résultats retournés par PandaScore.</p>}
      {lastUpdated && <p className="text-right text-[9px] text-gray-500">Dernière réponse fournisseur : {dateLabel(lastUpdated)}</p>}
      <p className="rounded-lg bg-[#111116] p-3 text-[10px] leading-relaxed text-gray-500">
        Les cotes bookmaker et probabilités de pronostic ne sont pas fournies par cette intégration. Aucun score, résultat ou pronostic n'est inventé.
      </p>
    </section>
  );
}
