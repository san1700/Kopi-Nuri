"use client";

import { BrandManager, type BrandRow } from "@/components/admin/brand-manager";
import { OutletManager, type OutletRow } from "@/components/admin/outlet-manager";
import { SegmentedControl } from "@/components/ui/kopi-ui";
import { useUrlTab } from "@/components/ui/use-url-tab";

const TABS = [
  { value: "brand", label: "Brand" },
  { value: "outlet", label: "Outlet" },
] as const;

export function BrandOutletClient({
  brands,
  outlets,
}: {
  brands: BrandRow[];
  outlets: OutletRow[];
}) {
  const [tab, setTab] = useUrlTab(TABS);
  return (
    <div>
      <div className="mb-3.5">
        <SegmentedControl options={[...TABS]} value={tab} onChange={setTab} />
      </div>
      {tab === "brand" ? <BrandManager brands={brands} /> : <OutletManager outlets={outlets} />}
    </div>
  );
}
