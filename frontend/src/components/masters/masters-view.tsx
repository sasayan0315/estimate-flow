"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, Package, Plus } from "lucide-react";
import { SearchBox } from "@/components/form/search-box";
import { SelectField } from "@/components/form/select-field";
import { customerMaster } from "@/components/masters/customers";
import { MasterPanel } from "@/components/masters/master-panel";
import { productMaster } from "@/components/masters/products";
import { PageHeader } from "@/components/patterns/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMasters } from "@/hooks/use-masters";
import {
  masterFilterStore,
  syncMasterFilterFromUrl,
  toMasterQuery,
  updateMasterFilter,
  type MasterTab,
} from "@/lib/master-filter";

const TABS = [
  { value: "clients", label: "取引先マスタ", icon: Building2 },
  { value: "items", label: "商品マスタ", icon: Package },
];
const ANY_KIND = "all";

export function MastersView() {
  const url = useSearchParams();
  const filter = masterFilterStore.use();
  const masters = useMasters();
  const [creating, setCreating] = useState(false);
  const products = filter.tab === "items";
  const label = products ? productMaster.label : customerMaster.label;

  useEffect(syncMasterFilterFromUrl, [url]);

  const panel = { query: toMasterQuery(filter), creating, onCreateEnd: () => setCreating(false) };
  return (
    <main className="flex min-h-full flex-col lg:h-full">
      <Tabs
        value={filter.tab}
        onValueChange={(v) => updateMasterFilter({ tab: v as MasterTab })}
        className="min-h-0 flex-1 gap-0"
      >
        <PageHeader title="マスタ管理" className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <TabsList
            aria-label="マスタの種類"
            className="h-[calc(var(--control-height)+4px)]! bg-secondary max-sm:w-full"
          >
            {TABS.map(({ value, label, icon: Icon }) => (
              <TabsTrigger
                key={value}
                value={value}
                className="h-full px-4 text-(length:--text-data) font-semibold data-active:bg-card data-active:text-primary-strong"
              >
                <Icon className="size-3.5" />
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {products && (
            <SelectField
              value={filter.kind || ANY_KIND}
              onChange={(v) => updateMasterFilter({ kind: v === ANY_KIND ? "" : v })}
              options={[
                { value: ANY_KIND, label: "すべての種別" },
                ...(masters?.kinds.map((k) => ({ value: k.id, label: k.name })) ?? []),
              ]}
              aria-label="案件種別で絞り込み"
              className="h-(--control-height) w-40 max-sm:w-32"
            />
          )}
          <SearchBox
            value={filter.q}
            onChange={(q) => updateMasterFilter({ q })}
            label={`${label}を検索`}
            placeholder={products ? "商品名・詳細・番号で検索" : "取引先名・よみがな・番号で検索"}
            className="sm:ml-auto sm:max-lg:w-44"
          />
          <Button onClick={() => setCreating(true)}>
            <Plus />
            {label}を登録
          </Button>
        </PageHeader>
        <TabsContent value="clients" className="flex min-h-0 flex-col">
          <MasterPanel def={customerMaster} {...panel} />
        </TabsContent>
        <TabsContent value="items" className="flex min-h-0 flex-col">
          <MasterPanel def={productMaster} {...panel} />
        </TabsContent>
      </Tabs>
    </main>
  );
}
