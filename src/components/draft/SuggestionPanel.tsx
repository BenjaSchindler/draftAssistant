"use client";

import { useState } from "react";
import { useSuggestions } from "@/hooks/useSuggestions";
import { useChampionIndex } from "@/hooks/useChampions";
import { ChampIcon } from "@/components/champion/ChampIcon";
import { useDraftStore, onClockTarget } from "@/store/draftStore";
import { ARCHETYPE_LABEL } from "@/lib/engine/weights";
import type {
  CompStatus,
  ScoredCandidate,
  SuggestionResponse,
} from "@/lib/engine/types";

const GAP_LABEL: Record<string, string> = {
  NEED_AP: "No AP",
  NEED_AD: "No AD",
  NEED_FRONTLINE: "No frontline",
  NEED_ENGAGE: "No engage",
  NEED_CC: "Low CC",
  NEED_SCALING: "No scaling carry",
};
const WARN_LABEL: Record<string, string> = {
  ALL_AD_WARNING: "All-AD team (easy to itemize against)",
  ALL_AP_WARNING: "All-AP team (easy to itemize against)",
  NO_FRONTLINE: "No frontline to absorb damage",
  NO_ENGAGE: "No way to start a fight",
  COUNTERED_BY_ENEMY_COMP: "Comp is countered by the enemy",
};

export function SuggestionPanel() {
  const { data, isError, isFetching, openRole } = useSuggestions();
  const { byKey } = useChampionIndex();
  const advisingSide = useDraftStore((s) => s.advisingSide);

  function place(championKey: number) {
    const champ = byKey.get(championKey);
    if (!champ || !openRole) return;
    const st = useDraftStore.getState();
    const oc = onClockTarget(st);
    if (oc?.kind === "pick" && oc.side === st.advisingSide && oc.role === openRole) {
      st.place(champ.id);
    } else {
      st.setPick(st.advisingSide, openRole, champ.id);
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 rounded-lg border border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] p-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-neutral-200">
          Suggestions{" "}
          {openRole && <span className="text-neutral-500">· {openRole}</span>}
        </span>
        {data && (
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
              data.phase === "blind"
                ? "bg-sky-500/20 text-sky-300"
                : "bg-amber-500/20 text-amber-300"
            }`}
          >
            {data.phase === "blind" ? "BLIND PICK" : "COUNTER"}
            {isFetching && " …"}
          </span>
        )}
      </div>

      {!openRole && (
        <Empty>Draft complete — every {advisingSide} slot is filled.</Empty>
      )}
      {data?.degraded && (
        <div className="rounded bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300">
          No meta data — run <code>npm run build:meta</code>. Showing comp-only
          ranking.
        </div>
      )}
      {data && <Banner data={data} />}
      {data && <CompStatusView comp={data.comp} />}

      {isError && <Empty>Couldn’t reach the suggestion engine.</Empty>}

      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">
        {!data && !isError && openRole && <Empty>Analyzing draft…</Empty>}
        {data?.candidates.map((c, i) => (
          <SuggestionCard
            key={c.championKey}
            rank={i + 1}
            cand={c}
            onPick={() => place(c.championKey)}
          />
        ))}
        {data && data.candidates.length === 0 && openRole && (
          <Empty>No candidates for this role.</Empty>
        )}
      </div>
    </div>
  );
}

function Banner({ data }: { data: SuggestionResponse }) {
  const note =
    data.comp.rpsNote ??
    (data.phase === "blind"
      ? "Enemy unknown — favoring safe, flexible picks with comp upside."
      : "Weighting counters and synergy as picks come in.");
  return (
    <div className="rounded border border-[var(--color-rift-border)] bg-black/20 px-2 py-1 text-[11px] text-neutral-400">
      {note}
    </div>
  );
}

function CompStatusView({ comp }: { comp: CompStatus }) {
  const ad = Math.round(comp.vector.adShare * 100);
  const ap = 100 - ad;
  return (
    <div className="flex flex-col gap-1.5 rounded border border-[var(--color-rift-border)] bg-black/20 p-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-neutral-400">
          Comp:{" "}
          <span className="text-neutral-200">
            {ARCHETYPE_LABEL[comp.ourArchetype.primary]}
          </span>
        </span>
        <span className="text-neutral-500">{comp.vector.size}/5</span>
      </div>
      {comp.vector.size > 0 && (
        <div className="flex h-2 overflow-hidden rounded bg-neutral-700 text-[0]">
          <div className="bg-orange-500" style={{ width: `${ad}%` }} />
          <div className="bg-sky-400" style={{ width: `${ap}%` }} />
        </div>
      )}
      <div className="flex items-center justify-between text-[10px] text-neutral-500">
        <span>{ad}% AD</span>
        <span>{ap}% AP</span>
      </div>
      {comp.gaps.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {comp.gaps.map((g) => (
            <span
              key={g}
              className="rounded bg-yellow-500/15 px-1.5 py-0.5 text-[10px] text-yellow-300"
            >
              {GAP_LABEL[g] ?? g}
            </span>
          ))}
        </div>
      )}
      {comp.warnings.map((w) => (
        <div key={w} className="text-[10px] text-red-400">
          ⚠ {WARN_LABEL[w] ?? w}
        </div>
      ))}
    </div>
  );
}

function SuggestionCard({
  rank,
  cand,
  onPick,
}: {
  rank: number;
  cand: ScoredCandidate;
  onPick: () => void;
}) {
  const { byKey } = useChampionIndex();
  const [open, setOpen] = useState(false);
  const champ = byKey.get(cand.championKey);

  return (
    <div className="rounded border border-[var(--color-rift-border)] bg-black/20">
      <div className="flex items-center gap-2 p-1.5">
        <span className="w-5 text-center text-xs text-neutral-500">{rank}</span>
        {champ && <ChampIcon champion={champ} size={32} className="rounded" />}
        <button
          onClick={onPick}
          className="min-w-0 flex-1 text-left hover:underline"
          title="Assign to your open slot"
        >
          <div className="truncate text-sm text-neutral-100">
            {champ?.name ?? `#${cand.championKey}`}
          </div>
        </button>
        {cand.blindSafe && (
          <span title="Safe blind pick" className="text-[10px] text-sky-300">
            ◇
          </span>
        )}
        <span className="w-9 text-right text-sm font-semibold tabular-nums text-neutral-100">
          {Math.round(cand.display)}
        </span>
        <button
          onClick={() => setOpen((o) => !o)}
          className="px-1 text-neutral-500 hover:text-neutral-200"
          title="Why?"
        >
          {open ? "▾" : "▸"}
        </button>
      </div>
      {open && <WhyBreakdown cand={cand} />}
    </div>
  );
}

function WhyBreakdown({ cand }: { cand: ScoredCandidate }) {
  const { byKey } = useChampionIndex();
  const rows: { label: string; value: number }[] = [
    { label: "Meta win rate", value: cand.contributions.base },
    { label: "Matchups", value: cand.contributions.matchup },
    { label: "Synergy", value: cand.contributions.synergy },
    { label: "Comp fit", value: cand.contributions.comp },
    { label: "Blind safety", value: cand.contributions.blind },
  ].filter((r) => Math.abs(r.value) >= 0.05);

  return (
    <div className="border-t border-[var(--color-rift-border)] px-2 py-2 text-[11px]">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2">
          <span className="w-24 shrink-0 text-neutral-500">{r.label}</span>
          <div className="relative h-1.5 flex-1 rounded bg-neutral-700">
            <div
              className={`absolute top-0 h-1.5 rounded ${
                r.value >= 0 ? "bg-green-500" : "bg-red-500"
              }`}
              style={{
                left: "50%",
                width: `${Math.min(50, Math.abs(r.value) * 6)}%`,
                transform: r.value >= 0 ? "none" : "translateX(-100%)",
              }}
            />
          </div>
          <span
            className={`w-10 text-right tabular-nums ${
              r.value >= 0 ? "text-green-400" : "text-red-400"
            }`}
          >
            {r.value >= 0 ? "+" : ""}
            {r.value.toFixed(1)}
          </span>
        </div>
      ))}
      {cand.reasons.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 text-neutral-400">
          {cand.reasons.map((r, i) => (
            <li key={i}>• {r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-[var(--color-rift-border)] p-6 text-center text-sm text-neutral-500">
      {children}
    </div>
  );
}
