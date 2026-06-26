"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSuggestions } from "@/hooks/useSuggestions";
import { useChampionIndex } from "@/hooks/useChampions";
import { ChampIcon } from "@/components/champion/ChampIcon";
import { ChampionPicker } from "@/components/champion/ChampionPicker";
import {
  useDraftStore,
  onClockTarget,
  ourOpenRoles,
  selectIsOurPickTurn,
  type CompPlan,
} from "@/store/draftStore";
import { ARCHETYPE_LABEL, ARCHETYPE_SHORT } from "@/lib/engine/weights";
import { ARCHETYPES } from "@/lib/engine/types";
import { POSITION_LABELS, type Position, type Side } from "@/lib/types";
import type {
  CompStatus,
  ScoredCandidate,
  SuggestionResponse,
} from "@/lib/engine/types";

function shortRole(role: Position): string {
  return role === "JUNGLE"
    ? "JG"
    : role === "SUPPORT"
      ? "SUP"
      : role === "ADC"
        ? "BOT"
        : POSITION_LABELS[role].toUpperCase();
}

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

// Color per trait-badge kind (see engine `CandidateTagKind`).
const TAG_TONE: Record<string, string> = {
  counter: "bg-emerald-500/15 text-emerald-300",
  safe: "bg-sky-500/15 text-sky-300",
  target: "bg-cyan-500/15 text-cyan-300",
  cc: "bg-violet-500/15 text-violet-300",
  engage: "bg-rose-500/15 text-rose-300",
  frontline: "bg-amber-500/15 text-amber-300",
  peel: "bg-teal-500/15 text-teal-300",
  scaling: "bg-green-500/15 text-green-300",
  poke: "bg-fuchsia-500/15 text-fuchsia-300",
  priority: "bg-pink-500/15 text-pink-300",
  trend: "bg-blue-500/15 text-blue-300",
  ap: "bg-indigo-500/15 text-indigo-300",
  ad: "bg-orange-500/15 text-orange-300",
};

// Tier chip color (1=S … 5=D). Strong tiers read green, weak tiers red.
const TIER_LETTER = ["S", "A", "B", "C", "D"];
const TIER_TONE = [
  "bg-emerald-500/20 text-emerald-300 ring-emerald-500/40",
  "bg-lime-500/20 text-lime-300 ring-lime-500/40",
  "bg-neutral-500/20 text-neutral-300 ring-neutral-500/40",
  "bg-amber-500/20 text-amber-300 ring-amber-500/40",
  "bg-red-500/20 text-red-300 ring-red-500/40",
];
function TierChip({ tier }: { tier: number }) {
  const i = Math.min(4, Math.max(0, tier - 1));
  return (
    <span
      title={`Meta tier ${TIER_LETTER[i]} at this role`}
      className={`shrink-0 rounded px-1 text-[10px] font-bold ring-1 ${TIER_TONE[i]}`}
    >
      {TIER_LETTER[i]}
    </span>
  );
}

export function SuggestionPanel() {
  const { data, isError, isFetching, openRoles } = useSuggestions();
  const { byKey } = useChampionIndex();
  const advisingSide = useDraftStore((s) => s.advisingSide);
  const canPick = useDraftStore(selectIsOurPickTurn);

  function place(cand: ScoredCandidate) {
    const champ = byKey.get(cand.championKey);
    if (!champ) return;
    const st = useDraftStore.getState();
    if (st.mode === "free") {
      st.setPick(st.advisingSide, cand.position, champ.id);
      return;
    }
    // Draft mode: only on our pick turn — hover it; the user confirms with Lock In.
    const oc = onClockTarget(st);
    if (oc?.kind === "pick" && oc.side === st.advisingSide) {
      st.hover(champ.id, cand.position);
    }
  }

  const roleLabel =
    openRoles.length === 1
      ? POSITION_LABELS[openRoles[0]]
      : openRoles.length > 1
        ? "any role"
        : null;

  return (
    <div className="flex h-full flex-col gap-3 rounded-lg border border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] p-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-neutral-200">
          Suggestions{" "}
          {roleLabel && <span className="text-neutral-500">· {roleLabel}</span>}
        </span>
        {data && openRoles.length > 0 && (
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

      <RoleFilter />

      {openRoles.length === 0 && (
        <Empty>Draft complete — every {advisingSide} slot is filled.</Empty>
      )}
      {data?.degraded && (
        <div className="rounded bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300">
          No meta data — run <code>npm run build:meta</code>. Showing comp-only
          ranking.
        </div>
      )}
      {data && openRoles.length > 0 && <Banner data={data} />}
      {data && openRoles.length > 0 && <EnemyPlanCard comp={data.comp} />}
      {data && openRoles.length > 0 && <CompPlanControl comp={data.comp} />}
      {data && openRoles.length > 0 && <WinConditionCard comp={data.comp} />}
      {data && openRoles.length > 0 && <CompStatusView comp={data.comp} />}

      {isError && <Empty>Couldn’t reach the suggestion engine.</Empty>}

      {openRoles.length > 0 &&
        (data ? (
          <CandidateList
            candidates={data.candidates}
            showRole={openRoles.length !== 1}
            canPick={canPick}
            onPick={place}
          />
        ) : (
          !isError && <Empty>Analyzing draft…</Empty>
        ))}
    </div>
  );
}

/** How many rows to reveal per infinite-scroll step. */
const PAGE = 24;

/** The ranked champion list: searchable across every scored champion (so you can
 *  look up any champ's score), windowed with infinite scroll for performance, and
 *  scrolling independently of the comp cards above it. */
function CandidateList({
  candidates,
  showRole,
  canPick,
  onPick,
}: {
  candidates: ScoredCandidate[];
  showRole: boolean;
  canPick: boolean;
  onPick: (cand: ScoredCandidate) => void;
}) {
  const { byKey } = useChampionIndex();
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(PAGE);

  // Keep each champ's true rank (its standing in the full ranked list) even when
  // the list is filtered by search.
  const ranked = useMemo(
    () => candidates.map((cand, i) => ({ cand, rank: i + 1 })),
    [candidates],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ranked;
    return ranked.filter(({ cand }) =>
      (byKey.get(cand.championKey)?.name.toLowerCase() ?? "").includes(q),
    );
  }, [ranked, query, byKey]);

  // Reset the window when the search changes (not on background refetches, so the
  // user's scroll position survives a re-rank).
  useEffect(() => setVisible(PAGE), [query]);

  function onScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 160)
      setVisible((v) => (v < filtered.length ? v + PAGE : v));
  }

  const shown = filtered.slice(0, visible);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search any champion…"
        className="shrink-0 rounded-md border border-[var(--color-rift-border)] bg-black/30 px-3 py-1.5 text-sm outline-none focus:border-blue-500"
      />
      <div
        onScroll={onScroll}
        className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto"
      >
        {shown.map(({ cand, rank }) => (
          <SuggestionCard
            key={`${cand.championKey}:${cand.position}`}
            rank={rank}
            cand={cand}
            showRole={showRole}
            canPick={canPick}
            onPick={() => onPick(cand)}
          />
        ))}
        {filtered.length === 0 && (
          <Empty>
            {query
              ? `No champion matches “${query}”.`
              : "No candidates for this role."}
          </Empty>
        )}
        {visible < filtered.length && (
          <button
            onClick={() => setVisible((v) => v + PAGE)}
            className="shrink-0 rounded border border-[var(--color-rift-border)] py-1.5 text-[11px] text-neutral-400 hover:bg-white/5"
          >
            Show more ({filtered.length - visible})
          </button>
        )}
      </div>
      {filtered.length > 0 && (
        <div className="shrink-0 text-center text-[10px] text-neutral-500">
          {Math.min(visible, filtered.length)} of {filtered.length}
          {query ? " matching" : ""}
        </div>
      )}
    </div>
  );
}

const FILTER_ROLES: Position[] = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];

/** Lane filter for the suggestion list: "All" ranks across every open role
 *  (flexible pick-order), or focus a single role. Drives the store's activeRole;
 *  roles already filled on our side are disabled. */
function RoleFilter() {
  const picks = useDraftStore((s) => s.picks);
  const advisingSide = useDraftStore((s) => s.advisingSide);
  const activeRole = useDraftStore((s) => s.activeRole);
  const setActiveRole = useDraftStore((s) => s.setActiveRole);

  const open = ourOpenRoles(picks, advisingSide);
  if (open.length === 0) return null;

  // A stale focus on a now-filled role behaves as "All".
  const active = activeRole && open.includes(activeRole) ? activeRole : null;

  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="mr-0.5 text-[10px] uppercase tracking-wide text-neutral-500">
        Lane
      </span>
      <FilterButton active={active === null} onClick={() => setActiveRole(null)}>
        All
      </FilterButton>
      {FILTER_ROLES.map((r) => {
        const isOpen = open.includes(r);
        return (
          <FilterButton
            key={r}
            active={active === r}
            disabled={!isOpen}
            onClick={() => setActiveRole(r)}
            title={
              isOpen
                ? `Only ${POSITION_LABELS[r]} picks`
                : `${POSITION_LABELS[r]} already filled`
            }
          >
            {shortRole(r)}
          </FilterButton>
        );
      })}
    </div>
  );
}

function FilterButton({
  active,
  disabled,
  onClick,
  title,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
        active
          ? "bg-blue-600 text-white"
          : disabled
            ? "cursor-not-allowed text-neutral-600"
            : "bg-white/5 text-neutral-300 hover:bg-white/10"
      }`}
    >
      {children}
    </button>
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

/** Reads the enemy's team comp and tells you how to beat it: "Enemy: Protect the
 *  Carry → counter with Poke / Split." The counter chips are one-click — they set
 *  your game plan, biasing the score toward that style. Only shown once the enemy
 *  comp is readable (engine gates `enemyPlan` at ≥2 enemy picks). */
function EnemyPlanCard({ comp }: { comp: CompStatus }) {
  const preferred = useDraftStore((s) => s.preferredComp);
  const setPreferred = useDraftStore((s) => s.setPreferredComp);
  const plan = comp.enemyPlan;
  if (!plan) return null;

  return (
    <div className="flex flex-col gap-1.5 rounded border border-rose-500/30 bg-rose-500/5 p-2">
      <div className="flex items-center gap-1.5 text-[11px]">
        <span className="font-medium text-rose-300">⚔ Enemy comp</span>
        <span className="font-semibold text-neutral-100">
          {ARCHETYPE_LABEL[plan.archetype]}
        </span>
      </div>
      {plan.counters.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-[10px]">
          <span className="text-neutral-400">Counter it → go</span>
          {plan.counters.map((c, i) => (
            <span key={c} className="flex items-center gap-1">
              {i > 0 && <span className="text-neutral-500">or</span>}
              <button
                onClick={() => setPreferred(c)}
                title={`Aim for a ${ARCHETYPE_LABEL[c]} comp — sets your game plan`}
                className={`rounded px-1.5 py-0.5 font-semibold transition ${
                  preferred === c
                    ? "bg-cyan-500/30 text-cyan-200 ring-1 ring-cyan-400/50"
                    : "bg-white/5 text-cyan-300 hover:bg-white/10"
                }`}
              >
                {ARCHETYPE_SHORT[c]}
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Lets the user choose a team-comp game plan (or follow the engine's suggestion)
 *  and shows what that plan currently resolves to. The choice feeds the score's
 *  `target` term via the suggestion request. */
function CompPlanControl({ comp }: { comp: CompStatus }) {
  const preferred = useDraftStore((s) => s.preferredComp);
  const setPreferred = useDraftStore((s) => s.setPreferredComp);

  return (
    <div className="flex flex-col gap-1 rounded border border-[var(--color-rift-border)] bg-black/20 p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-neutral-300">
          Game plan
        </span>
        <select
          value={preferred}
          onChange={(e) => setPreferred(e.target.value as CompPlan)}
          className="rounded border border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] px-1.5 py-0.5 text-[11px] text-neutral-100 outline-none focus:border-neutral-400"
          title="Bias suggestions toward a team-composition style"
        >
          <option value="AUTO">Auto (suggested)</option>
          <option value="OFF">Off</option>
          {ARCHETYPES.map((a) => (
            <option key={a} value={a}>
              {ARCHETYPE_LABEL[a]}
            </option>
          ))}
        </select>
      </div>
      <PlanHint preferred={preferred} comp={comp} />
    </div>
  );
}

function PlanHint({
  preferred,
  comp,
}: {
  preferred: CompPlan;
  comp: CompStatus;
}) {
  if (preferred === "OFF")
    return (
      <span className="text-[10px] text-neutral-500">
        Game plan isn’t influencing the score.
      </span>
    );
  if (preferred === "AUTO") {
    if (!comp.recommendedArchetype)
      return (
        <span className="text-[10px] text-neutral-500">
          Analyzing the draft — no clear plan yet.
        </span>
      );
    return (
      <span className="text-[10px] text-cyan-300/90">
        Suggested:{" "}
        <span className="font-semibold">
          {ARCHETYPE_SHORT[comp.recommendedArchetype]}
        </span>
        {comp.recommendReason && (
          <span className="text-neutral-500"> · {comp.recommendReason}</span>
        )}
      </span>
    );
  }
  return (
    <span className="text-[10px] text-cyan-300/90">
      Targeting{" "}
      <span className="font-semibold">{ARCHETYPE_SHORT[preferred]}</span>
      {comp.recommendedArchetype && comp.recommendedArchetype !== preferred && (
        <span className="text-neutral-500">
          {" "}
          · suggested {ARCHETYPE_SHORT[comp.recommendedArchetype]}
        </span>
      )}
    </span>
  );
}

/** The game plan's "win condition": the key champion + lane to draft around (e.g.
 *  the hypercarry for Protect, the split threat for Split). Lets the user pin it,
 *  flags when it's banned/taken, and offers a one-click switch to the best backup. */
function WinConditionCard({ comp }: { comp: CompStatus }) {
  const anchor = comp.anchor;
  const pinned = useDraftStore((s) => s.pinnedAnchor);
  const pinAnchor = useDraftStore((s) => s.pinAnchor);
  const clearPinnedAnchor = useDraftStore((s) => s.clearPinnedAnchor);
  const advisingSide = useDraftStore((s) => s.advisingSide);
  const activeRole = useDraftStore((s) => s.activeRole);
  const picks = useDraftStore((s) => s.picks);
  const bans = useDraftStore((s) => s.bans);
  const canPick = useDraftStore(selectIsOurPickTurn);
  const { byKey, byId } = useChampionIndex();
  const [picking, setPicking] = useState(false);

  if (!comp.targetArchetype || !anchor) return null;

  const enemy: Side = advisingSide === "blue" ? "red" : "blue";
  const ourIds = new Set(
    picks[advisingSide].map((p) => p.championId).filter(Boolean) as string[],
  );
  const enemyIds = new Set(
    picks[enemy].map((p) => p.championId).filter(Boolean) as string[],
  );
  const banIds = new Set([...bans.blue, ...bans.red].filter(Boolean) as string[]);
  // Everything already off the board — can't anchor on a taken champion.
  const usedIds = new Set<string>([
    ...picks.blue.map((p) => p.championId),
    ...picks.red.map((p) => p.championId),
    ...bans.blue,
    ...bans.red,
  ].filter(Boolean) as string[]);

  const bestChamp =
    anchor.primary != null ? byKey.get(anchor.primary) : undefined;

  function hoverChamp(championId: string, role: Position | null) {
    const st = useDraftStore.getState();
    if (st.mode === "free") {
      if (role) st.setPick(st.advisingSide, role, championId);
      return;
    }
    const oc = onClockTarget(st);
    if (oc?.kind === "pick" && oc.side === st.advisingSide)
      st.hover(championId, role ?? undefined);
  }

  // Pin any champion the user picks from the full roster, defaulting its lane to
  // the focused lane, else the plan's anchor lane.
  function chooseAnchor(championId: string) {
    pinAnchor(championId, pinned?.role ?? activeRole ?? anchor?.role ?? null);
    setPicking(false);
  }

  const pinChamp = pinned ? byId.get(pinned.championId) : undefined;
  const pinSecured = !!pinned && ourIds.has(pinned.championId);
  const pinTaken =
    !!pinned &&
    !pinSecured &&
    (enemyIds.has(pinned.championId) || banIds.has(pinned.championId));
  const canSwitch = pinTaken && bestChamp && bestChamp.id !== pinned?.championId;

  return (
    <div className="flex flex-col gap-1.5 rounded border border-[var(--color-rift-border)] bg-black/20 p-2">
      <span className="text-[11px] font-medium text-neutral-300">
        🎯 Win condition
        <span className="ml-1 text-neutral-500">· {anchor.label}</span>
      </span>

      {pinned && pinChamp ? (
        <div className="flex items-center gap-2">
          <ChampIcon champion={pinChamp} size={28} className="rounded" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm text-neutral-100">
                {pinChamp.name}
              </span>
              <select
                value={pinned.role ?? ""}
                onChange={(e) =>
                  pinAnchor(pinned.championId, (e.target.value as Position) || null)
                }
                title="Lane for this anchor"
                className="rounded border border-[var(--color-rift-border)] bg-[var(--color-rift-panel)] px-1 py-0.5 text-[10px] font-semibold text-neutral-200 outline-none"
              >
                {pinned.role == null && <option value="">—</option>}
                {FILTER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {shortRole(r)}
                  </option>
                ))}
              </select>
            </div>
            <StatusPill
              tone={pinSecured ? "good" : pinTaken ? "bad" : "plan"}
              label={pinSecured ? "✓ Secured" : pinTaken ? "✗ Taken" : "📌 Planned"}
            />
          </div>
          {!pinSecured && !pinTaken && canPick && pinned.role && (
            <ActionBtn onClick={() => hoverChamp(pinChamp.id, pinned.role)}>
              Pick
            </ActionBtn>
          )}
          {!pinSecured && (
            <ActionBtn subtle onClick={clearPinnedAnchor}>
              Unpin
            </ActionBtn>
          )}
        </div>
      ) : bestChamp ? (
        <div className="flex items-center gap-2">
          <ChampIcon champion={bestChamp} size={28} className="rounded" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm text-neutral-100">
                {bestChamp.name}
              </span>
              {anchor.role && (
                <span className="rounded bg-white/10 px-1 text-[10px] font-semibold text-neutral-300">
                  {shortRole(anchor.role)}
                </span>
              )}
            </div>
            <span className="text-[10px] text-neutral-500">Suggested anchor</span>
          </div>
          {canPick && anchor.role && (
            <ActionBtn onClick={() => hoverChamp(bestChamp.id, anchor.role)}>
              Pick
            </ActionBtn>
          )}
          <ActionBtn onClick={() => pinAnchor(bestChamp.id, anchor.role)}>
            📌 Pin
          </ActionBtn>
        </div>
      ) : (
        <span className="text-[10px] text-neutral-500">
          No available pick for this plan — consider another comp.
        </span>
      )}

      {pinTaken &&
        (canSwitch ? (
          <ActionBtn onClick={() => pinAnchor(bestChamp!.id, anchor.role)}>
            ⇄ Switch to {bestChamp!.name}
            {anchor.role ? ` (${shortRole(anchor.role)})` : ""}
          </ActionBtn>
        ) : (
          <span className="text-[10px] text-red-400">
            No replacement available — consider another plan.
          </span>
        ))}

      {!pinSecured && anchor.alternatives.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-neutral-500">Backups:</span>
          {anchor.alternatives.map((alt) => {
            const c = byKey.get(alt.championKey);
            if (!c) return null;
            return (
              <button
                key={alt.championKey}
                onClick={() => pinAnchor(c.id, alt.role)}
                title={`Pin ${c.name} (${shortRole(alt.role)})`}
                className="rounded ring-1 ring-transparent transition hover:ring-cyan-400/60"
              >
                <ChampIcon champion={c} size={22} className="rounded" />
              </button>
            );
          })}
        </div>
      )}

      <button
        onClick={() => setPicking(true)}
        className="self-start text-[10px] text-cyan-300/90 transition hover:text-cyan-200 hover:underline"
      >
        + Choose any champion…
      </button>

      <ChampionPicker
        open={picking}
        title={`Anchor — ${anchor.label}`}
        disabledIds={usedIds}
        onSelect={chooseAnchor}
        onClose={() => setPicking(false)}
      />
    </div>
  );
}

function StatusPill({
  tone,
  label,
}: {
  tone: "good" | "bad" | "plan";
  label: string;
}) {
  const cls =
    tone === "good"
      ? "bg-emerald-500/15 text-emerald-300"
      : tone === "bad"
        ? "bg-red-500/15 text-red-300"
        : "bg-cyan-500/15 text-cyan-300";
  return (
    <span
      className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${cls}`}
    >
      {label}
    </span>
  );
}

function ActionBtn({
  children,
  onClick,
  subtle,
}: {
  children: React.ReactNode;
  onClick: () => void;
  subtle?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 rounded px-2 py-1 text-[11px] font-medium transition ${
        subtle
          ? "text-neutral-400 hover:bg-white/10 hover:text-neutral-200"
          : "bg-white/10 text-neutral-100 hover:bg-white/20"
      }`}
    >
      {children}
    </button>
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
  showRole,
  canPick,
  onPick,
}: {
  rank: number;
  cand: ScoredCandidate;
  showRole: boolean;
  canPick: boolean;
  onPick: () => void;
}) {
  const { byKey } = useChampionIndex();
  const [open, setOpen] = useState(false);
  const champ = byKey.get(cand.championKey);
  const flex = cand.flexRoles.filter((r) => r !== cand.position);

  return (
    <div className="rounded border border-[var(--color-rift-border)] bg-black/20">
      <div className="flex items-center gap-2 p-1.5">
        <span className="w-5 text-center text-xs text-neutral-500">{rank}</span>
        {champ && <ChampIcon champion={champ} size={32} className="rounded" />}
        {cand.tier !== null && <TierChip tier={cand.tier} />}
        <button
          onClick={onPick}
          disabled={!canPick}
          className={`min-w-0 flex-1 text-left ${
            canPick ? "hover:underline" : "cursor-default"
          }`}
          title={
            canPick
              ? `Hover ${champ?.name ?? "champion"} for your ${POSITION_LABELS[cand.position]} slot`
              : "Wait for your pick turn"
          }
        >
          <div className="flex min-w-0 items-center gap-1.5">
            {showRole && (
              <span className="shrink-0 rounded bg-white/10 px-1 text-[10px] font-semibold text-neutral-300">
                {shortRole(cand.position)}
              </span>
            )}
            <span className="truncate text-sm text-neutral-100">
              {champ?.name ?? `#${cand.championKey}`}
            </span>
            {flex.length > 0 && (
              <span
                title={`Also playable: ${flex.map((r) => POSITION_LABELS[r]).join(", ")}`}
                className="shrink-0 text-[10px] text-emerald-400"
              >
                ⇄{flex.map(shortRole).join("/")}
              </span>
            )}
          </div>
        </button>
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
      {cand.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 pb-1.5 pl-12 pr-2">
          {cand.tags.map((t) => (
            <span
              key={`${t.kind}:${t.label}`}
              title={t.detail}
              className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                TAG_TONE[t.kind] ?? "bg-white/10 text-neutral-300"
              }`}
            >
              {t.label}
            </span>
          ))}
        </div>
      )}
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
    { label: "Comp plan", value: cand.contributions.target },
    { label: "Blind safety", value: cand.contributions.blind },
    { label: "Pick timing", value: cand.contributions.timing },
    { label: "Comfort", value: cand.contributions.comfort },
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
