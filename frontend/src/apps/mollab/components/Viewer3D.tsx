import React, { useEffect, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import type { DockingInteraction } from "../types";

const EMPTY_INTERACTIONS: DockingInteraction[] = [];

interface Props {
  ligandMolblock?: string | null;
  receptorPdb?: string | null;
  receptorFormat?: "pdb" | "cif";
  pocketCenter?: number[] | null;
  interactions?: DockingInteraction[];
  height?: number;
  showCartoon?: boolean;
  showSurface?: boolean;
  showPocketSticks?: boolean;
  showHbonds?: boolean;
  initialSpin?: boolean;
}

export const Viewer3D: React.FC<Props> = ({
  ligandMolblock,
  receptorPdb,
  receptorFormat = "pdb",
  pocketCenter,
  interactions = EMPTY_INTERACTIONS,
  height = 360,
  showCartoon = true,
  showSurface = true,
  showPocketSticks = true,
  showHbonds = true,
  initialSpin = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);
  const [spin, setSpin] = useState(initialSpin);
  const [surfaceOn, setSurfaceOn] = useState(false);
  const [renderErr, setRenderErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const initAndRender = async () => {
      if (!containerRef.current || (!ligandMolblock && !receptorPdb)) return;
      try {
        setRenderErr(null);
        const $3DmolMod = await import("3dmol");
        if (cancelled || !containerRef.current) return;
        const $3Dmol = ($3DmolMod as any).default ?? $3DmolMod;

        // Clear any prior WebGL canvas cleanly
        containerRef.current.innerHTML = "";
        const viewer = $3Dmol.createViewer(containerRef.current, {
          backgroundColor: "#060b16",
        });
        viewerRef.current = viewer;

        if (receptorPdb) {
          const recModel = viewer.addModel(receptorPdb, receptorFormat);
          if (showCartoon) {
            recModel.setStyle({ hetflag: false }, { cartoon: { color: "spectrum", opacity: 0.85 } });
          } else {
            recModel.setStyle({ hetflag: false }, { line: { color: "#334155" } });
          }
          if (!ligandMolblock) {
            recModel.setStyle(
              { hetflag: true, not: { resn: ["HOH", "DOD", "WAT"] } },
              {
                stick: { radius: 0.24, colorscheme: "greenCarbon" },
                sphere: { scale: 0.24, colorscheme: "greenCarbon" },
              }
            );
          }
          if (showPocketSticks && pocketCenter && pocketCenter.length === 3) {
            viewer.setStyle(
              {
                model: recModel,
                within: {
                  distance: 6.5,
                  sel: { x: pocketCenter[0], y: pocketCenter[1], z: pocketCenter[2] },
                },
              },
              {
                cartoon: showCartoon ? { color: "spectrum", opacity: 0.7 } : {},
                stick: { radius: 0.14, colorscheme: "Jmol" },
              }
            );
          }
          if (showSurface && pocketCenter && pocketCenter.length === 3) {
            try {
              viewer.addSurface(
                $3Dmol.SurfaceType.VDW,
                { opacity: 0.25, color: "#94a3b8" },
                {
                  within: {
                    distance: 8.0,
                    sel: { x: pocketCenter[0], y: pocketCenter[1], z: pocketCenter[2] },
                  },
                }
              );
            } catch {
              // surface optional if WebGL memory limited
            }
          }
        }

        if (ligandMolblock) {
          const ligModel = viewer.addModel(ligandMolblock, "sdf");
          if (receptorPdb) {
            ligModel.setStyle(
              {},
              {
                stick: { radius: 0.24, colorscheme: "greenCarbon" },
                sphere: { scale: 0.24, colorscheme: "greenCarbon" },
              }
            );
          } else {
            ligModel.setStyle(
              {},
              {
                stick: { radius: 0.2, colorscheme: "Jmol" },
                sphere: { scale: 0.28, colorscheme: "Jmol" },
              }
            );
            if (surfaceOn) {
              try {
                viewer.addSurface(
                  $3Dmol.SurfaceType.VDW,
                  { opacity: 0.35, colorscheme: "Jmol" },
                  { model: ligModel }
                );
              } catch {
                // optional
              }
            }
          }

          if (showHbonds && interactions.length > 0) {
            for (const inter of interactions) {
              if (
                (inter.interaction_type === "H-Bond" || inter.interaction_type === "Salt Bridge") &&
                inter.ligand_coord.length === 3 &&
                inter.receptor_coord.length === 3
              ) {
                const color = inter.interaction_type === "H-Bond" ? "#fbbf24" : "#f472b6";
                viewer.addCylinder({
                  start: { x: inter.ligand_coord[0], y: inter.ligand_coord[1], z: inter.ligand_coord[2] },
                  end: { x: inter.receptor_coord[0], y: inter.receptor_coord[1], z: inter.receptor_coord[2] },
                  radius: 0.08,
                  color,
                  dashed: true,
                  fromCap: 1,
                  toCap: 1,
                });
              }
            }
          }

          viewer.zoomTo({ model: ligModel }, 450);
          if (receptorPdb) {
            viewer.zoom(1.15, 250);
          }
        } else if (receptorPdb && !ligandMolblock && pocketCenter && pocketCenter.length === 3) {
          viewer.zoomTo({
            within: {
              distance: 12.0,
              sel: { x: pocketCenter[0], y: pocketCenter[1], z: pocketCenter[2] },
            },
          });
        } else {
          viewer.zoomTo();
        }

        if (spin) {
          viewer.spin("y", 0.5);
        } else {
          viewer.spin(false);
        }
        viewer.render();
      } catch (e) {
        if (!cancelled) {
          setRenderErr(e instanceof Error ? e.message : "Failed to initialize 3D WebGL viewer.");
        }
      }
    };

    void initAndRender();

    return () => {
      cancelled = true;
      try {
        if (viewerRef.current) {
          viewerRef.current.spin(false);
          viewerRef.current.clear();
          viewerRef.current = null;
        }
      } catch {
        // ignore cleanup error
      }
    };
  }, [
    ligandMolblock,
    receptorPdb,
    receptorFormat,
    pocketCenter,
    interactions,
    showCartoon,
    showSurface,
    showPocketSticks,
    showHbonds,
    surfaceOn,
  ]);

  useEffect(() => {
    try {
      if (viewerRef.current) {
        if (spin) {
          viewerRef.current.spin("y", 0.5);
        } else {
          viewerRef.current.spin(false);
        }
      }
    } catch {
      // ignore spin toggle errors
    }
  }, [spin]);

  return (
    <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#060b16]">
      <div ref={containerRef} style={{ height: `${height}px`, width: "100%" }} />

      <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5">
        {!receptorPdb && (
          <button
            type="button"
            onClick={() => setSurfaceOn((v) => !v)}
            className={`px-2 py-1 rounded text-[10px] font-semibold border backdrop-blur-sm ${
              surfaceOn
                ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                : "bg-slate-900/85 border-slate-700 text-slate-300"
            }`}
          >
            Surface
          </button>
        )}
        <button
          type="button"
          onClick={() => setSpin((s) => !s)}
          title="Toggle 3D rotation"
          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold border backdrop-blur-sm ${
            spin
              ? "bg-emerald-500/25 border-emerald-400 text-emerald-100"
              : "bg-slate-900/85 border-slate-700 text-slate-300"
          }`}
        >
          <RotateCw className="w-3 h-3" />
          Spin
        </button>
      </div>

      {renderErr && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 text-xs text-rose-300 p-4 text-center">
          {renderErr}
        </div>
      )}
    </div>
  );
};
