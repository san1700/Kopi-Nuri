"use client";

import { useCallback, useEffect, useState } from "react";
import { Gift } from "lucide-react";
import { getMemberRewardCatalog } from "@/app/actions/member-portal";
import { Chips, LoadFailed, MemberPage, memberCard } from "@/components/member/parts";
import { RedeemFlow, RewardRow } from "@/components/member/redeem-flow";
import { useCached } from "@/components/member/use-cached";
import { CheckGroup, FilterButton, FilterChip, FilterOverlay } from "@/components/ui/data-tools";
import { EmptyState } from "@/components/ui/kopi-ui";
import { ListSkeleton } from "@/components/ui/skeleton";
import { sortByReady, type MemberReward, type MemberRewardCatalog } from "@/lib/member-reward";
import { REWARD_POINT_TIERS, countRewardsByPointTier } from "@/lib/reward-tiers";

type Group = "ALL" | "DRINK" | "SNACK" | "FOOD" | "MERCH" | "BUNDLE" | "OTHER";
type Tier = "100" | "500" | "1000";

const GROUPS: ReadonlyArray<{ value: Group; label: string }> = [
  { value: "ALL", label: "Semua" },
  { value: "DRINK", label: "Minuman" },
  { value: "SNACK", label: "Snack" },
  { value: "FOOD", label: "Makanan" },
  { value: "MERCH", label: "Merchandise" },
  { value: "BUNDLE", label: "Paket" },
  { value: "OTHER", label: "Lainnya" },
];
const TIERS = REWARD_POINT_TIERS.map((tier) => String(tier) as Tier);
const tierLabel = (tier: Tier) => `${Number(tier).toLocaleString("id-ID")} poin`;

const groupOf = (reward: MemberReward): Group =>
  reward.kind === "SINGLE" ? (reward.category ?? "OTHER") : reward.kind;

export default function RewardPage() {
  const [data, setData] = useCached<MemberRewardCatalog | null>("reward", null);
  const [failed, setFailed] = useState(false);
  const [group, setGroup] = useState<Group>("ALL");
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [draft, setDraft] = useState<Tier[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [picked, setPicked] = useState<MemberReward | null>(null);

  const load = useCallback(async () => {
    const result = await getMemberRewardCatalog().catch(() => null);
    if (result?.data) setData(result.data);
    setFailed(!result?.data);
  }, [setData]);

  useEffect(() => {
    const id = setTimeout(load);
    return () => clearTimeout(id);
  }, [load]);

  const all = data ? data.rewards.filter((r) => r.isRedeemableAlone) : [];
  const inGroup = all.filter((r) => group === "ALL" || groupOf(r) === group);
  const byTier = (selected: Tier[]) =>
    inGroup.filter((r) => !selected.length || selected.includes(String(r.pointCost) as Tier));
  const shown = data ? sortByReady(byTier(tiers), data) : [];
  const counts = countRewardsByPointTier(inGroup);

  return (
    <MemberPage
      title="Reward"
      sub={data ? `Saldo ${data.balance.toLocaleString("id-ID")} poin` : "Memuat saldo"}
      action={
        <FilterButton
          count={tiers.length}
          onClick={() => {
            setDraft(tiers);
            setFilterOpen(true);
          }}
        />
      }
      bar={
        <>
          <Chips
            label="Kategori reward"
            options={GROUPS.filter(
              ({ value }) => value === "ALL" || all.some((r) => groupOf(r) === value)
            )}
            value={group}
            onChange={setGroup}
          />
          {tiers.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {tiers.map((tier) => (
                <FilterChip
                  key={tier}
                  label={tierLabel(tier)}
                  onRemove={() => setTiers(tiers.filter((t) => t !== tier))}
                />
              ))}
            </div>
          )}
        </>
      }
    >
      <div className={(data ? shown.length === 0 : failed) ? "my-auto" : `${memberCard} py-1`}>
        {failed && !data ? (
          <LoadFailed onRetry={load} />
        ) : !data ? (
          <ListSkeleton rows={8} />
        ) : shown.length === 0 ? (
          <EmptyState
            icon={<Gift size={24} />}
            title={all.length ? "Tidak ada yang cocok" : "Belum ada reward"}
            description={
              all.length
                ? "Coba kategori atau harga poin lain."
                : "Reward baru akan muncul di halaman ini."
            }
          />
        ) : (
          <ul className="content-enter divide-y divide-[var(--line)]">
            {shown.map((reward) => (
              <RewardRow key={reward.id} reward={reward} catalog={data} onPick={setPicked} />
            ))}
          </ul>
        )}
      </div>

      <FilterOverlay
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        onReset={() => setDraft([])}
        onApply={() => {
          setTiers(draft);
          setFilterOpen(false);
        }}
        total={data ? byTier(draft).length : null}
      >
        <CheckGroup
          legend="Harga poin"
          options={TIERS.map((tier) => ({
            value: tier,
            label: `${tierLabel(tier)} (${counts[tier]})`,
          }))}
          value={draft}
          onChange={setDraft}
        />
      </FilterOverlay>

      {data && (
        <RedeemFlow
          reward={picked}
          catalog={data}
          onClose={() => setPicked(null)}
          onCreated={load}
        />
      )}
    </MemberPage>
  );
}
