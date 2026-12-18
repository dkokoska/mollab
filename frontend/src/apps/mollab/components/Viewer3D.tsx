import React, { useEffect, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import type { DockingInteraction } from "../types";

const EMPTY_INTERACTIONS: DockingInteraction[] = [];
const EMPTY_RESIDUES: number[] = [];
const EMPTY_BUBBLES: { x: number; y: number; z: number; r: number; color: string; opacity?: number }[] = [];
const EMPTY_PHARMACOPHORE: {
  x: number;
  y: number;
  z: number;
  radius: number;
  color: string;
  label?: string;
  enabled?: boolean;
}[] = [];

interface Props {
  ligandMolblock?: string | null;
  overlayLigandMolblock?: string | null;
  receptorPdb?: string | null;
  receptorFormat?: "pdb" | "cif";
  nativeLigandPdb?: string | null;
  showNativeGhost?: boolean;
  pocketCenter?: number[] | null;
  pocketResidues?: number[];
  pocketBubbles?: { x: number; y: number; z: number; r: number; color: string; opacity?: number }[];
  pharmacophoreFeatures?: {
    x: number;
    y: number;
    z: number;
    radius: number;
    color: string;
    label?: string;
    enabled?: boolean;
  }[];
  trajectoryFrames?: string[] | null;
  activeFrameIndex?: number;
  vibrationData?: {
    xyz: string;
    vectors: number[][];
    amplitude?: number;
  } | null;
  orbitalCube?: {
    cubeData: string;
    isoval?: number;
    posColor?: string;
    negColor?: string;
  } | null;
  mirrorPlaneX?: number | null;
  initialPoseGhostMolblock?: string | null;
  atomScalars?: number[] | null;
  surfaceMode?: "none" | "esp" | "f_minus" | "f_plus" | "f_zero";
  dipoleVector?: number[] | null;
  interactions?: DockingInteraction[];
  height?: number;
  showCartoon?: boolean;
  showSurface?: boolean;
  showPocketSticks?: boolean;
  showHbonds?: boolean;
  initialSpin?: boolean;
  cameraFocus?: "pocket" | "protein";
}

export const Viewer3D: React.FC<Props> = ({
  ligandMolblock,
  overlayLigandMolblock = null,
  receptorPdb,
  receptorFormat = "pdb",
  nativeLigandPdb,
  showNativeGhost = true,
  pocketCenter,
  pocketResidues = EMPTY_RESIDUES,
  pocketBubbles = EMPTY_BUBBLES,
  pharmacophoreFeatures = EMPTY_PHARMACOPHORE,
  trajectoryFrames = null,
  activeFrameIndex = 0,
  vibrationData = null,
  orbitalCube = null,
  mirrorPlaneX = null,
  initialPoseGhostMolblock = null,
  atomScalars = null,
  surfaceMode = "none",
  dipoleVector = null,
  interactions = EMPTY_INTERACTIONS,
  height = 360,
  showCartoon = true,
  showSurface = true,
  showPocketSticks = true,
  showHbonds = true,
  initialSpin = false,
  cameraFocus = "pocket",
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);
  const ligModelIdRef = useRef<number | null>(null);
  const recModelRef = useRef<any>(null);
  const trajModelRef = useRef<any>(null);
  const [spin, setSpin] = useState(initialSpin);
  const [surfaceOn, setSurfaceOn] = useState(false);
  const [focusMode, setFocusMode] = useState<"pocket" | "protein">(cameraFocus);
  const [renderErr, setRenderErr] = useState<string | null>(null);

  useEffect(() => {
    setFocusMode(cameraFocus);
  }, [cameraFocus]);

  useEffect(() => {
    let cancelled = false;

    const initAndRender = async () => {
        if (
          (!ligandMolblock && !(trajectoryFrames && trajectoryFrames.length > 0) && !vibrationData) &&
          !receptorPdb
        )
          return;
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

        if (vibrationData && vibrationData.xyz && vibrationData.vectors.length > 0 && !trajectoryFrames && !ligandMolblock && !receptorPdb) {
          const rawLines = vibrationData.xyz.trim().split(/\r?\n/);
          const nAtoms = parseInt((rawLines[0] || "").trim(), 10);
          if (Number.isFinite(nAtoms) && nAtoms > 0 && rawLines.length >= 2 + nAtoms) {
            const coords: { sym: string; x: number; y: number; z: number }[] = [];
            for (let ai = 0; ai < nAtoms; ai++) {
              const parts = rawLines[2 + ai].trim().split(/\s+/);
              if (parts.length >= 4) {
                coords.push({
                  sym: parts[0],
                  x: parseFloat(parts[1]),
                  y: parseFloat(parts[2]),
                  z: parseFloat(parts[3]),
                });
              }
            }
            const amp = vibrationData.amplitude ?? 0.42;
            const nFrames = 16;
            const frameBlocks: string[] = [];
            for (let fk = 0; fk < nFrames; fk++) {
              const phase = Math.sin((2.0 * Math.PI * fk) / nFrames);
              const lines = [String(coords.length), `frame ${fk}`];
              for (let ai = 0; ai < coords.length; ai++) {
                const c = coords[ai];
                const vec = vibrationData.vectors[ai] || [0, 0, 0];
                const nx = (c.x + amp * phase * (vec[0] || 0)).toFixed(4);
                const ny = (c.y + amp * phase * (vec[1] || 0)).toFixed(4);
                const nz = (c.z + amp * phase * (vec[2] || 0)).toFixed(4);
                lines.push(`${c.sym} ${nx} ${ny} ${nz}`);
              }
              frameBlocks.push(lines.join("\n"));
            }
            const vibModel = viewer.addModelsAsFrames(frameBlocks.join("\n"), "xyz");
            vibModel.setStyle(
              {},
              {
                stick: { radius: 0.18, colorscheme: "Jmol" },
                sphere: { scale: 0.25, colorscheme: "Jmol" },
              }
            );
            viewer.zoomTo({}, 260);
            viewer.animate({ loop: "forward", reps: 0, step: 1, interval: 65 });
            viewer.render();
            return;
          }
        }

        if (receptorPdb) {
          const recModel = viewer.addModel(receptorPdb, receptorFormat);
          recModelRef.current = recModel;
          const hasLigandLike = Boolean(ligandMolblock || (trajectoryFrames && trajectoryFrames.length > 0));
          if (showCartoon) {
            recModel.setStyle(
              { hetflag: false },
              { cartoon: { color: "spectrum", opacity: focusMode === "pocket" ? 0.48 : 0.85 } }
            );
          } else {
            recModel.setStyle({ hetflag: false }, { line: { color: "#334155" } });
          }
          recModel.setStyle(
            { elem: ["FE", "MG", "MN", "ZN", "CU"] },
            { sphere: { scale: 0.48, color: "#f59e0b" } }
          );
          if (!hasLigandLike) {
            recModel.setStyle(
              { hetflag: true, not: { resn: ["HOH", "DOD", "WAT"] } },
              {
                stick: { radius: 0.24, colorscheme: "greenCarbon" },
                sphere: { scale: 0.24, colorscheme: "greenCarbon" },
              }
            );
          }
          if (showPocketSticks && pocketResidues.length > 0) {
            recModel.setStyle(
              { resi: pocketResidues },
              {
                cartoon: showCartoon ? { color: "spectrum", opacity: focusMode === "pocket" ? 0.45 : 0.7 } : {},
                stick: { radius: 0.14, colorscheme: "Jmol" },
              }
            );
            recModel.setStyle(
              { elem: ["FE", "MG", "MN", "ZN", "CU"] },
              { sphere: { scale: 0.48, color: "#f59e0b" } }
            );
          }
          if (showSurface && pocketResidues.length > 0) {
            try {
              viewer.addSurface(
                $3Dmol.SurfaceType.VDW,
                { opacity: 0.22, color: "#94a3b8" },
                { model: recModel, resi: pocketResidues }
              );
            } catch {
              // surface optional if WebGL memory limited
            }
          }
        }

        if (nativeLigandPdb && showNativeGhost) {
          try {
            const natModel = viewer.addModel(nativeLigandPdb, "pdb");
            natModel.setStyle(
              {},
              {
                stick: { radius: 0.12, color: "#f59e0b", opacity: 0.55 },
              }
            );
          } catch {
            // optional native overlay
          }
        }

        trajModelRef.current = null;
        ligModelIdRef.current = null;
        if (trajectoryFrames && trajectoryFrames.length > 0) {
          if (initialPoseGhostMolblock) {
            try {
              const ghostModel = viewer.addModel(initialPoseGhostMolblock, "sdf");
              ghostModel.setStyle(
                {},
                {
                  stick: { radius: 0.11, color: "#f59e0b", opacity: 0.45 },
                }
              );
            } catch {
              // optional t=0 ghost
            }
          }
          const multiSdf = trajectoryFrames.map((m) => m.trimEnd()).join("\n$$$$\n") + "\n$$$$\n";
          const trajModel = viewer.addModelsAsFrames(multiSdf, "sdf");
          trajModelRef.current = trajModel;
          const trajId = typeof trajModel?.getID === "function" ? trajModel.getID() : undefined;
          if (typeof trajId === "number") {
            ligModelIdRef.current = trajId;
          }
          trajModel.setStyle(
            {},
            {
              stick: { radius: 0.24, colorscheme: "greenCarbon" },
              sphere: { scale: 0.24, colorscheme: "greenCarbon" },
            }
          );
          if (showPocketSticks && recModelRef.current && typeof trajId === "number") {
            viewer.setStyle(
              {
                model: recModelRef.current,
                within: { distance: 6.5, sel: { model: trajId } },
              },
              {
                cartoon: showCartoon ? { color: "spectrum", opacity: focusMode === "pocket" ? 0.45 : 0.7 } : {},
                stick: { radius: 0.14, colorscheme: "Jmol" },
              }
            );
            recModelRef.current.setStyle(
              { elem: ["FE", "MG", "MN", "ZN", "CU"] },
              { sphere: { scale: 0.48, color: "#f59e0b" } }
            );
          }
          const clampedFrame = Math.max(0, Math.min(trajectoryFrames.length - 1, activeFrameIndex));
          await Promise.resolve(viewer.setFrame(clampedFrame));
          if (focusMode === "pocket" || !receptorPdb) {
            viewer.zoomTo(typeof trajId === "number" ? { model: trajId } : {}, 280);
            if (receptorPdb) viewer.zoom(0.88, 180);
          } else {
            viewer.zoomTo({}, 280);
          }
        } else if (ligandMolblock) {
          const ligModel = viewer.addModel(ligandMolblock, "sdf");
          const ligId = typeof ligModel?.getID === "function" ? ligModel.getID() : undefined;
          if (typeof ligId === "number") {
            ligModelIdRef.current = ligId;
          }
          if (receptorPdb) {
            ligModel.setStyle(
              {},
              {
                stick: { radius: 0.24, colorscheme: "greenCarbon" },
                sphere: { scale: 0.24, colorscheme: "greenCarbon" },
              }
            );
            if (showPocketSticks && recModelRef.current && typeof ligId === "number") {
              viewer.setStyle(
                {
                  model: recModelRef.current,
                  within: { distance: 6.5, sel: { model: ligId } },
                },
                {
                  cartoon: showCartoon ? { color: "spectrum", opacity: focusMode === "pocket" ? 0.45 : 0.7 } : {},
                  stick: { radius: 0.14, colorscheme: "Jmol" },
                }
              );
              recModelRef.current.setStyle(
                { elem: ["FE", "MG", "MN", "ZN", "CU"] },
                { sphere: { scale: 0.48, color: "#f59e0b" } }
              );
            }
          } else {
            ligModel.setStyle(
              {},
              {
                stick: { radius: 0.2, colorscheme: "Jmol" },
                sphere: { scale: 0.28, colorscheme: "Jmol" },
              }
            );
            if (atomScalars && atomScalars.length > 0 && surfaceMode && surfaceMode !== "none") {
              try {
                const atoms = typeof ligModel.selectedAtoms === "function" ? ligModel.selectedAtoms({}) : [];
                for (let idx = 0; idx < atoms.length && idx < atomScalars.length; idx++) {
                  const val = atomScalars[idx];
                  atoms[idx].qval = val;
                  atoms[idx].properties = { ...(atoms[idx].properties || {}), qval: val };
                }
                const scheme =
                  surfaceMode === "esp"
                    ? new $3Dmol.Gradient.RWB(-0.45, 0.45)
                    : surfaceMode === "f_minus"
                    ? new $3Dmol.Gradient.RWB(0.24, -0.02)
                    : surfaceMode === "f_plus"
                    ? new $3Dmol.Gradient.RWB(-0.02, 0.24)
                    : new $3Dmol.Gradient.RWB(0.22, -0.02);
                viewer.addSurface(
                  $3Dmol.SurfaceType.SAS,
                  {
                    opacity: 0.78,
                    map: { prop: "qval", scheme },
                  },
                  { model: ligModel }
                );
                if (surfaceMode === "esp" && dipoleVector && dipoleVector.length >= 3 && atoms.length > 0) {
                  const mag = Math.hypot(dipoleVector[0], dipoleVector[1], dipoleVector[2]);
                  if (mag > 0.25) {
                    let cx = 0;
                    let cy = 0;
                    let cz = 0;
                    for (const a of atoms) {
                      cx += a.x || 0;
                      cy += a.y || 0;
                      cz += a.z || 0;
                    }
                    cx /= atoms.length;
                    cy /= atoms.length;
                    cz /= atoms.length;
                    const scale = Math.min(3.5, Math.max(1.6, mag * 0.45)) / mag;
                    viewer.addArrow({
                      start: {
                        x: cx - dipoleVector[0] * scale * 0.5,
                        y: cy - dipoleVector[1] * scale * 0.5,
                        z: cz - dipoleVector[2] * scale * 0.5,
                      },
                      end: {
                        x: cx + dipoleVector[0] * scale * 0.5,
                        y: cy + dipoleVector[1] * scale * 0.5,
                        z: cz + dipoleVector[2] * scale * 0.5,
                      },
                      radius: 0.11,
                      radiusRatio: 2.2,
                      mid: 0.78,
                      color: "#38bdf8",
                    });
                  }
                }
              } catch {
                // optional quantum surface overlay
              }
            } else if (surfaceOn) {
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
                (inter.interaction_type === "H-Bond" ||
                  inter.interaction_type === "Salt Bridge" ||
                  inter.interaction_type === "Metal Anchor") &&
                inter.ligand_coord.length === 3 &&
                inter.receptor_coord.length === 3
              ) {
                const color =
                  inter.interaction_type === "Salt Bridge"
                    ? "#f472b6"
                    : inter.interaction_type === "Metal Anchor"
                    ? "#f59e0b"
                    : "#fbbf24";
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

          const zoomSel =
            typeof ligModelIdRef.current === "number" ? { model: ligModelIdRef.current } : {};
          if (focusMode === "pocket" || !receptorPdb) {
            viewer.zoomTo(zoomSel, 320);
            if (receptorPdb) {
              viewer.zoom(0.88, 220);
            }
          } else {
            viewer.zoomTo({}, 320);
          }
        } else if (receptorPdb && !ligandMolblock && !(trajectoryFrames && trajectoryFrames.length > 0) && focusMode === "pocket" && pocketResidues.length > 0) {
          viewer.zoomTo({ resi: pocketResidues }, 320);
          viewer.zoom(0.85, 220);
        } else {
          viewer.zoomTo({}, 320);
        }

        if (spin) {
          viewer.spin("y", 0.5);
        } else {
          viewer.spin(false);
        }

        if (pocketBubbles.length > 0) {
          for (const b of pocketBubbles) {
            viewer.addSphere({
              center: { x: b.x, y: b.y, z: b.z },
              radius: Math.max(0.75, b.r * 0.62),
              color: b.color || "#10b981",
              opacity: b.opacity ?? 0.42,
            });
          }
        }

        if (pharmacophoreFeatures.length > 0) {
          for (const pf of pharmacophoreFeatures) {
            if (pf.enabled === false) continue;
            viewer.addSphere({
              center: { x: pf.x, y: pf.y, z: pf.z },
              radius: Math.max(0.55, pf.radius * 0.68),
              color: pf.color || "#38bdf8",
              opacity: 0.34,
            });
            viewer.addSphere({
              center: { x: pf.x, y: pf.y, z: pf.z },
              radius: 0.22,
              color: pf.color || "#38bdf8",
              opacity: 0.92,
            });
          }
        }

        if (overlayLigandMolblock) {
          try {
            const ovModel = viewer.addModel(overlayLigandMolblock, "sdf");
            ovModel.setStyle(
              {},
              {
                stick: { radius: 0.2, color: "#22d3ee", opacity: 0.92 },
                sphere: { scale: 0.2, color: "#22d3ee", opacity: 0.92 },
              }
            );
          } catch {
            // optional aligned pharmacophore hit overlay
          }
        }

        if (orbitalCube?.cubeData) {
          try {
            const iso = Math.max(0.008, Math.abs(orbitalCube.isoval ?? 0.035));
            viewer.addVolumetricData(orbitalCube.cubeData, "cube", {
              isoval: iso,
              color: orbitalCube.posColor || "#38bdf8",
              opacity: 0.76,
              smoothness: 2,
            });
            viewer.addVolumetricData(orbitalCube.cubeData, "cube", {
              isoval: -iso,
              color: orbitalCube.negColor || "#f43f5e",
              opacity: 0.76,
              smoothness: 2,
            });
          } catch {
            // optional MO cube volumetric surface
          }
        }

        if (typeof mirrorPlaneX === "number" && Number.isFinite(mirrorPlaneX)) {
          try {
            viewer.addBox({
              center: { x: mirrorPlaneX, y: 0, z: 0 },
              dimensions: { w: 0.06, h: 12, d: 12 },
              color: "#38bdf8",
              opacity: 0.16,
            });
          } catch {
            // optional mirror divider
          }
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
        recModelRef.current = null;
        ligModelIdRef.current = null;
        trajModelRef.current = null;
        if (viewerRef.current) {
          try {
            viewerRef.current.stopAnimate();
          } catch {
            // ignore
          }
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
    overlayLigandMolblock,
    trajectoryFrames,
    vibrationData,
    orbitalCube,
    mirrorPlaneX,
    initialPoseGhostMolblock,
    atomScalars,
    surfaceMode,
    dipoleVector,
    receptorPdb,
    receptorFormat,
    nativeLigandPdb,
    showNativeGhost,
    pocketCenter,
    pocketResidues,
    pocketBubbles,
    pharmacophoreFeatures,
    interactions,
    showCartoon,
    showSurface,
    showPocketSticks,
    showHbonds,
    surfaceOn,
  ]);

  useEffect(() => {
    const viewer = viewerRef.current;
    const traj = trajModelRef.current;
    if (!viewer || !traj || !trajectoryFrames || trajectoryFrames.length === 0) return;
    const clamped = Math.max(0, Math.min(trajectoryFrames.length - 1, activeFrameIndex));
    let cancelled = false;
    Promise.resolve(traj.setFrame(clamped))
      .then(() => {
        if (!cancelled && viewerRef.current) {
          viewerRef.current.render();
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeFrameIndex, trajectoryFrames]);

  useEffect(() => {
    try {
      const viewer = viewerRef.current;
      if (!viewer) return;
      if (recModelRef.current && showCartoon) {
        recModelRef.current.setStyle(
          { hetflag: false },
          { cartoon: { color: "spectrum", opacity: focusMode === "pocket" ? 0.48 : 0.85 } }
        );
      }
      if (focusMode === "pocket" && (ligandMolblock || (trajectoryFrames && trajectoryFrames.length > 0)) && typeof ligModelIdRef.current === "number") {
        viewer.zoomTo({ model: ligModelIdRef.current }, 320);
        if (receptorPdb) {
          viewer.zoom(0.88, 220);
        }
      } else if (receptorPdb && !ligandMolblock && !(trajectoryFrames && trajectoryFrames.length > 0) && focusMode === "pocket" && pocketResidues.length > 0) {
        viewer.zoomTo({ resi: pocketResidues }, 320);
        viewer.zoom(0.85, 220);
      } else {
        viewer.zoomTo({}, 320);
      }
      viewer.render();
    } catch {
      // ignore live focus zoom errors
    }
  }, [focusMode, showCartoon, ligandMolblock, receptorPdb, pocketCenter, pocketResidues]);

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
        {receptorPdb && (ligandMolblock || (trajectoryFrames && trajectoryFrames.length > 0) || pocketResidues.length > 0) && (
          <div className="inline-flex items-center rounded border border-slate-700 bg-slate-900/90 backdrop-blur-sm p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setFocusMode("pocket")}
              className={`px-2 py-0.5 rounded font-semibold transition ${
                focusMode === "pocket"
                  ? "bg-emerald-500/25 text-emerald-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Pocket Zoom
            </button>
            <button
              type="button"
              onClick={() => setFocusMode("protein")}
              className={`px-2 py-0.5 rounded font-semibold transition ${
                focusMode === "protein"
                  ? "bg-cyan-500/25 text-cyan-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Whole Protein
            </button>
          </div>
        )}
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
