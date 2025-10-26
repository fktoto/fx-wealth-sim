'use client';
import React, { useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer, Legend, Area, AreaChart, BarChart, Bar } from "recharts";
import { Download, RefreshCcw } from "lucide-react";

// 円表示
const fmtJPY = (n: number) => n.toLocaleString("ja-JP", { style: "currency", currency: "JPY", maximumFractionDigits: 0 });

// シミュレーションモード
type Mode = "deterministic" | "random";

// 入力パラメータ型
interface Params {
  startYear: number;
  endYear: number;
  initialCapital: number; // 初期資金
  tradesPerYear: number; // 年間トレード回数
  winRate: number; // 勝率 0-1
  rr: number; // リスクリワード（勝ちのR倍）
  riskPerTrade: number; // 1トレードのリスク（資金比） 0-1
  taxRate: number; // 年税率（利益に対して）0-1
  withdrawRate: number; // 年1回、純利益からの出金率 0-1
  mode: Mode; // 決定論 or 乱数
  seed: number; // 乱数シード
}

// 線形合同法の簡易PRNG（再現性）
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

// 1トレードの資金更新（勝ち/負け）
const applyTrade = (equity: number, risk: number, rr: number, win: boolean) => {
  const f = risk; // 資金に対するリスク割合
  if (win) return equity * (1 + f * rr);
  return equity * (1 - f);
};

// 決定論：幾何平均で1トレードあたりの増加率を算出
const deterministicMultiplier = (p: number, f: number, rr: number) => {
  const g = Math.exp(p * Math.log(1 + f * rr) + (1 - p) * Math.log(1 - f));
  return g; // 1トレードの幾何平均倍率
};

// 年次シミュレーション
interface YearRow {
  year: number;
  startCapital: number;
  endBeforeTax: number;
  yearlyProfit: number;
  tax: number;
  netProfit: number;
  withdraw: number;
  endCapital: number; // 税引＆出金後（翌年の運用資金）
}

function simulate(params: Params): { rows: YearRow[]; series: { year: number; 資産: number; 年間利益: number; 出金額: number }[] } {
  const {
    startYear,
    endYear,
    initialCapital,
    tradesPerYear,
    winRate,
    rr,
    riskPerTrade,
    taxRate,
    withdrawRate,
    mode,
    seed,
  } = params;

  const rows: YearRow[] = [];
  const series: { year: number; 資産: number; 年間利益: number; 出金額: number }[] = [];

  let equity = initialCapital;
  const rand = rng(seed);

  for (let y = startYear; y <= endYear; y++) {
    const start = equity;

    if (mode === "deterministic") {
      const mult = deterministicMultiplier(winRate, riskPerTrade, rr);
      equity = equity * Math.pow(mult, Math.max(0, tradesPerYear));
    } else {
      // 乱数で勝敗列を生成
      for (let t = 0; t < Math.max(0, tradesPerYear); t++) {
        const win = rand() < winRate;
        equity = applyTrade(equity, riskPerTrade, rr, win);
      }
    }

    const endBeforeTax = equity;
    const yearlyProfit = endBeforeTax - start;
    const tax = yearlyProfit > 0 ? yearlyProfit * taxRate : 0;
    const netProfit = yearlyProfit - tax;
    const withdraw = netProfit > 0 ? netProfit * withdrawRate : 0;
    // 翌年の運用資金 = 元本 + (純利益 - 出金)
    equity = start + (netProfit - withdraw);

    rows.push({
      year: y,
      startCapital: start,
      endBeforeTax,
      yearlyProfit,
      tax,
      netProfit,
      withdraw,
      endCapital: equity,
    });

    series.push({ year: y, 資産: equity, 年間利益: yearlyProfit, 出金額: withdraw });
  }

  return { rows, series };
}

// CSV エクスポート
function toCSV(rows: YearRow[]) {
  const header = [
    "Year",
    "StartCapital",
    "EndBeforeTax",
    "YearlyProfit",
    "Tax",
    "NetProfit",
    "Withdraw",
    "EndCapital",
  ];
  const body = rows
    .map((r) => [r.year, r.startCapital, r.endBeforeTax, r.yearlyProfit, r.tax, r.netProfit, r.withdraw, r.endCapital].join(","))
    .join("\n");
  return header.join(",") + "\n" + body;
}

export default function FXWealthSimulator() {
  const thisYear = new Date().getFullYear();

  const [params, setParams] = useState<Params>({
    startYear: thisYear + 1,
    endYear: thisYear + 11,
    initialCapital: 2_000_000,
    tradesPerYear: 200,
    winRate: 0.55,
    rr: 1.2, // 勝ち1回あたり +1.2R
    riskPerTrade: 0.01, // 1% リスク
    taxRate: 0.2, // 20%
    withdrawRate: 0.2, // 純利益の20%を出金
    mode: "deterministic",
    seed: 42,
  });

  const { rows, series } = useMemo(() => simulate(params), [params]);

  const reset = () => {
    setParams((p) => ({ ...p }));
  };

  const downloadCSV = () => {
    const blob = new Blob([toCSV(rows)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fx_wealth_sim_${params.startYear}-${params.endYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen w-full bg-gray-50 text-gray-900">
      <div className="max-w-7xl mx-auto p-6 space-y-6">
        <h1 className="text-3xl font-bold tracking-tight">FX 資産運用シミュレーター</h1>
        <p className="text-sm text-gray-600">年次の税金・出金を考慮し、1トレードごとに複利で資産推移を計算します（表示：年間利益・出金額・資産額）。</p>

        {/* 入力フォーム */}
        <Card className="shadow-sm">
          <CardContent className="p-6 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label>表示開始年</Label>
              <Input
                type="number"
                value={params.startYear}
                onChange={(e) => setParams({ ...params, startYear: parseInt(e.target.value || "0", 10) })}
              />
            </div>
            <div className="space-y-2">
              <Label>表示終了年</Label>
              <Input
                type="number"
                value={params.endYear}
                onChange={(e) => setParams({ ...params, endYear: parseInt(e.target.value || "0", 10) })}
              />
            </div>
            <div className="space-y-2">
              <Label>初期資金（円）</Label>
              <Input
                type="number"
                value={params.initialCapital}
                onChange={(e) => setParams({ ...params, initialCapital: parseFloat(e.target.value || "0") })}
              />
            </div>

            <div className="space-y-2">
              <Label>年間トレード回数</Label>
              <Input
                type="number"
                value={params.tradesPerYear}
                onChange={(e) => setParams({ ...params, tradesPerYear: parseInt(e.target.value || "0", 10) })}
              />
            </div>
            <div className="space-y-2">
              <Label>勝率（%）</Label>
              <Input
                type="number"
                step="0.1"
                value={params.winRate * 100}
                onChange={(e) => setParams({ ...params, winRate: Math.min(100, Math.max(0, parseFloat(e.target.value || "0"))) / 100 })}
              />
            </div>
            <div className="space-y-2">
              <Label>リスクリワード（R）</Label>
              <Input
                type="number"
                step="0.1"
                value={params.rr}
                onChange={(e) => setParams({ ...params, rr: Math.max(0, parseFloat(e.target.value || "0")) })}
              />
            </div>

            <div className="space-y-2">
              <Label>1トレードのリスク（% / 資金比）</Label>
              <Input
                type="number"
                step="0.1"
                value={params.riskPerTrade * 100}
                onChange={(e) => setParams({ ...params, riskPerTrade: Math.min(100, Math.max(0, parseFloat(e.target.value || "0"))) / 100 })}
              />
            </div>
            <div className="space-y-2">
              <Label>年税率（%）※利益に対して</Label>
              <Input
                type="number"
                step="0.1"
                value={params.taxRate * 100}
                onChange={(e) => setParams({ ...params, taxRate: Math.min(100, Math.max(0, parseFloat(e.target.value || "0"))) / 100 })}
              />
            </div>
            <div className="space-y-2">
              <Label>年1回の出金率（%）※純利益から</Label>
              <Input
                type="number"
                step="0.1"
                value={params.withdrawRate * 100}
                onChange={(e) => setParams({ ...params, withdrawRate: Math.min(100, Math.max(0, parseFloat(e.target.value || "0"))) / 100 })}
              />
            </div>

            <div className="space-y-2">
              <Label>モード</Label>
              <Select value={params.mode} onValueChange={(v) => setParams({ ...params, mode: v as Mode })}>
                <SelectTrigger>
                  <SelectValue placeholder="モードを選択" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="deterministic">決定論（幾何平均）</SelectItem>
                  <SelectItem value="random">乱数シミュレーション（1回）</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {params.mode === "random" && (
              <div className="space-y-2">
                <Label>乱数シード</Label>
                <Input
                  type="number"
                  value={params.seed}
                  onChange={(e) => setParams({ ...params, seed: parseInt(e.target.value || "0", 10) })}
                />
              </div>
            )}

            <div className="flex items-end gap-3">
              <Button onClick={reset} variant="secondary" className="gap-2"><RefreshCcw className="w-4 h-4"/>再計算</Button>
              <Button onClick={downloadCSV} className="gap-2"><Download className="w-4 h-4"/>CSVダウンロード</Button>
            </div>
          </CardContent>
        </Card>

        {/* 概要 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="shadow-sm"><CardContent className="p-4"><div className="text-sm text-gray-500">開始年</div><div className="text-2xl font-semibold">{params.startYear}</div></CardContent></Card>
          <Card className="shadow-sm"><CardContent className="p-4"><div className="text-sm text-gray-500">終了年</div><div className="text-2xl font-semibold">{params.endYear}</div></CardContent></Card>
          <Card className="shadow-sm"><CardContent className="p-4"><div className="text-sm text-gray-500">初期資金</div><div className="text-2xl font-semibold">{fmtJPY(params.initialCapital)}</div></CardContent></Card>
        </div>

        {/* チャート */}
        <Card className="shadow-sm">
          <CardContent className="p-6">
            <div className="mb-4 font-medium">年次推移（資産・年間利益・出金額）</div>
            <ResponsiveContainer width="100%" height={360}>
              <ComposedChart data={series} />
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* テーブル */}
        <Card className="shadow-sm">
          <CardContent className="p-0 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-100">
                <tr className="text-left">
                  <th className="px-4 py-2">年</th>
                  <th className="px-4 py-2">年初資金</th>
                  <th className="px-4 py-2">年末資金（税前）</th>
                  <th className="px-4 py-2">年間利益</th>
                  <th className="px-4 py-2">税金</th>
                  <th className="px-4 py-2">純利益</th>
                  <th className="px-4 py-2">出金額</th>
                  <th className="px-4 py-2">年末資金（翌年の運用資金）</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.year} className="border-t">
                    <td className="px-4 py-2">{r.year}</td>
                    <td className="px-4 py-2">{fmtJPY(r.startCapital)}</td>
                    <td className="px-4 py-2">{fmtJPY(r.endBeforeTax)}</td>
                    <td className="px-4 py-2">{fmtJPY(r.yearlyProfit)}</td>
                    <td className="px-4 py-2">{fmtJPY(r.tax)}</td>
                    <td className="px-4 py-2">{fmtJPY(r.netProfit)}</td>
                    <td className="px-4 py-2">{fmtJPY(r.withdraw)}</td>
                    <td className="px-4 py-2 font-medium">{fmtJPY(r.endCapital)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card className="shadow-sm">
          <CardContent className="p-4 text-sm text-gray-600 leading-7">
            <div className="font-semibold mb-2">計算ロジック</div>
            <ul className="list-disc pl-5 space-y-1">
              <li>1トレードごとに複利計算：勝ち <code>+R×リスク%</code>、負け <code>-リスク%</code> で資金を更新。</li>
              <li>モード「決定論」：1トレード倍率 = <code>exp( p·ln(1+f·R) + (1-p)·ln(1-f) )</code> を用いて <code>tradesPerYear</code> 回累乗。</li>
              <li>年次処理：年間利益 = 年末資金(税前) - 年初資金。</li>
              <li>税金 = max(年間利益, 0) × 年税率。純利益 = 年間利益 - 税金。</li>
              <li>出金 = max(純利益, 0) × 出金率。翌年の運用資金 = 年初資金 + (純利益 - 出金)。</li>
              <li>年間損失の年は税・出金ともに 0。</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// Compose chart component (separated for clarity)
function ComposedChart({ data }: { data: { year: number; 資産: number; 年間利益: number; 出金額: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={360}>
      <LineChart data={data} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="year" />
        <YAxis tickFormatter={(v) => (v >= 1e8 ? `${Math.round(v / 1e8)}億` : v.toLocaleString("ja-JP"))} />
        <Tooltip formatter={(value: any, name: any) => [fmtJPY(Number(value)), String(name)]} labelFormatter={(l) => `${l}年`} />
        <Legend />
        <Line type="monotone" dataKey="資産" strokeWidth={2} />
        <Line type="monotone" dataKey="年間利益" strokeDasharray="4 4" />
        <Line type="monotone" dataKey="出金額" />
      </LineChart>
    </ResponsiveContainer>
  );
}
