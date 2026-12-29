import React, { useEffect, useState } from "react";
import { Palette } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { mollabApi } from "../../api";
import type { UvVisData } from "../../types";
import { SafeSvg } from "../../components/SafeSvg";

interface Props {
  activeSmiles: string;
  baseSvg: string;
  uvvis: UvVisData;
  audience: "dual" | "plain" | "chemist";
}

export const ChromophoreTab: React.FC<Props> = ({
  activeSmiles,
  baseSvg,
  uvvis,
  audience,
}) => {
  const [chromSvg, setChromSvg] = useState<string>(baseSvg);

  useEffect(() => {
    if (!uvvis.chromophore_atom_indices.length) {
      setChromSvg(baseSvg);
      return;
    }
    let active = true;
    mollabApi
      .getSpectraHighlightSvg(activeSmiles, uvvis.chromophore_atom_indices, "cyan")
      .then((res) => {
        if (active) setChromSvg(res.svg);
      })
      .catch(() => {
        if (active) setChromSvg(baseSvg);
      });
    return () => {
      active = false;
    };
  }, [activeSmiles, baseSvg, uvvis.chromophore_atom_indices]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Color Swatch + UV-Vis Spectrum */}
        <div className="xl:col-span-8 space-y-4">
          {/* Perceived Color Card */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div
              className="w-24 h-24 rounded-xl border-2 border-slate-700 shrink-0 shadow-lg flex items-end justify-center p-1.5"
              style={{ backgroundColor: uvvis.perceived_hex }}
            >
              <span className="px-1.5 py-0.5 rounded bg-slate-950/80 text-[10px] font-mono text-white">
                {uvvis.lambda_max_nm} nm
              </span>
            </div>

            <div className="space-y-1.5 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Palette className="w-4 h-4 text-cyan-300" />
                <span className="text-sm font-bold text-slate-100">
                  Perceived Color: {uvvis.perceived_color_name}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[10.5px] text-amber-200">
                  Absorbs {uvvis.absorbed_band_name}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                {uvvis.chromophore_motif} · {uvvis.pi_atom_count} conjugated π atoms · {uvvis.conjugated_pi_bonds} π bonds
              </div>
              {audience !== "chemist" && (
                <p className="text-[11.5px] text-slate-200 leading-relaxed">
                  <strong className="text-emerald-300">Plain English: </strong>
                  {uvvis.plain_english}
                </p>
              )}
              {audience !== "plain" && (
                <p className="text-[11px] font-mono text-slate-300 leading-relaxed">
                  <strong className="text-cyan-300 font-sans">Chemist Detail: </strong>
                  {uvvis.chemist_detail}
                </p>
              )}
            </div>
          </div>

          {/* UV-Vis Absorption Plot */}
          <div className="bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-xs text-slate-100">
                UV-Vis Absorption Spectrum (200 → 750 nm)
              </span>
              <span className="text-[10.5px] text-slate-400">
                Shaded band = Visible Light (380–750 nm)
              </span>
            </div>

            <div className="h-[255px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={uvvis.curve} margin={{ top: 10, right: 16, left: 0, bottom: 18 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <ReferenceArea x1={380} x2={450} fill="#7c3aed" fillOpacity={0.14} />
                  <ReferenceArea x1={450} x2={495} fill="#2563eb" fillOpacity={0.14} />
                  <ReferenceArea x1={495} x2={570} fill="#16a34a" fillOpacity={0.14} />
                  <ReferenceArea x1={570} x2={620} fill="#eab308" fillOpacity={0.14} />
                  <ReferenceArea x1={620} x2={750} fill="#dc2626" fillOpacity={0.14} />
                  <XAxis
                    dataKey="nm"
                    type="number"
                    domain={[200, 750]}
                    stroke="#94a3b8"
                    tick={{ fontSize: 10 }}
                    label={{ value: "Wavelength λ (nm)", position: "insideBottom", offset: -10, fill: "#94a3b8", fontSize: 11 }}
                  />
                  <YAxis stroke="#94a3b8" tick={{ fontSize: 10 }} domain={[0, 1.05]} />
                  <Tooltip contentStyle={{ backgroundColor: "#0b1426", borderColor: "#334155", fontSize: "11px" }} />
                  <ReferenceLine x={uvvis.lambda_max_nm} stroke="#22d3ee" strokeDasharray="4 4" />
                  <Area
                    type="monotone"
                    dataKey="absorbance"
                    name="Normalized Absorbance"
                    stroke={uvvis.is_colored ? uvvis.perceived_hex : "#94a3b8"}
                    fill={uvvis.is_colored ? uvvis.perceived_hex : "#94a3b8"}
                    fillOpacity={0.28}
                    strokeWidth={2.2}
                    dot={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            {/* Rainbow Reference Strip */}
            <div className="space-y-1">
              <div
                className="h-2.5 w-full rounded-full border border-slate-800"
                style={{
                  background:
                    "linear-gradient(to right, #334155 0%, #334155 32%, #7c3aed 38%, #2563eb 50%, #16a34a 64%, #eab308 75%, #ea580c 84%, #dc2626 100%)",
                }}
              />
              <div className="flex justify-between text-[10px] font-mono text-slate-400">
                <span>200 nm (UV-C)</span>
                <span>380 nm (Violet Edge)</span>
                <span>550 nm (Green/Yellow)</span>
                <span>750 nm (Red)</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Highlighted Conjugated Chromophore in 2D */}
        <div className="xl:col-span-4 bg-[#0d1424] border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="font-bold text-xs text-slate-100">
            Highlighted Conjugated Chromophore
          </div>
          <SafeSvg
            className="mol-svg-dark rounded-xl border border-slate-800 overflow-hidden flex items-center justify-center p-1 [&>svg]:w-full [&>svg]:max-h-[240px]"
            svg={chromSvg}
          />
          <p className="text-[11px] text-slate-400 leading-relaxed">
            Cyan highlights mark the largest connected cloud of sp²/aromatic atoms and lone-pair auxochromes sharing π electrons. Compare <strong>Aspirin</strong> (colorless UV) vs. <strong>Curcumin</strong> (yellow) vs. <strong>β-Carotene</strong> (orange) vs. <strong>Indigo</strong> (blue)!
          </p>
        </div>
      </div>
    </div>
  );
};
