import React, { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { CanvasEditor, Molecule } from "openchemlib";

export interface OpenChemLibEditorChange {
  smiles: string;
  molfile: string;
  formula: string;
  mw: number | null;
  atomCount: number;
  error?: string | null;
}

interface Props {
  smiles: string;
  loadSeq: number;
  darkCanvas: boolean;
  onChange: (info: OpenChemLibEditorChange) => void;
}

type OclModule = typeof import("openchemlib");

function extractInfo(mol: Molecule): OpenChemLibEditorChange {
  const atomCount = mol.getAllAtoms();
  if (atomCount <= 0) {
    return {
      smiles: "",
      molfile: "",
      formula: "",
      mw: null,
      atomCount: 0,
      error: null,
    };
  }
  const mf = mol.getMolecularFormula();
  return {
    smiles: mol.toIsomericSmiles(),
    molfile: mol.toMolfile(),
    formula: mf?.formula || "",
    mw: Number.isFinite(mf?.relativeWeight) ? Number(mf.relativeWeight.toFixed(2)) : null,
    atomCount,
    error: null,
  };
}

export const OpenChemLibEditor: React.FC<Props> = ({
  smiles,
  loadSeq,
  darkCanvas,
  onChange,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const oclRef = useRef<OclModule | null>(null);
  const editorRef = useRef<CanvasEditor | null>(null);
  const onChangeRef = useRef(onChange);
  const suppressRef = useRef(false);
  const initialSmilesRef = useRef(smiles);
  const lastLoadedSeqRef = useRef<number | null>(null);

  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  onChangeRef.current = onChange;

  useEffect(() => {
    let cancelled = false;
    setLoadErr(null);

    import("openchemlib")
      .then((mod) => {
        if (cancelled) return;
        const host = hostRef.current;
        if (!host) return;
        host.innerHTML = "";

        const editor = new mod.CanvasEditor(host, {
          initialMode: "molecule",
          readOnly: false,
        });

        oclRef.current = mod;
        editorRef.current = editor;

        editor.setOnChangeListener(() => {
          if (suppressRef.current || editor.isDestroyed) return;
          try {
            const mol = editor.getMolecule();
            onChangeRef.current(extractInfo(mol));
          } catch (e) {
            onChangeRef.current({
              smiles: "",
              molfile: "",
              formula: "",
              mw: null,
              atomCount: 0,
              error: e instanceof Error ? e.message : "Could not read drawn structure",
            });
          }
        });

        const seed = initialSmilesRef.current.trim();
        suppressRef.current = true;
        try {
          const mol = seed ? mod.Molecule.fromSmiles(seed) : new mod.Molecule(0, 0);
          editor.setMolecule(mol);
          lastLoadedSeqRef.current = loadSeq;
          onChangeRef.current(extractInfo(mol));
        } catch (e) {
          editor.setMolecule(new mod.Molecule(0, 0));
          onChangeRef.current({
            smiles: seed,
            molfile: "",
            formula: "",
            mw: null,
            atomCount: 0,
            error: e instanceof Error ? e.message : "Invalid SMILES",
          });
        } finally {
          suppressRef.current = false;
        }

        setReady(true);
      })
      .catch((e) => {
        if (cancelled) return;
        setLoadErr(e instanceof Error ? e.message : "Failed to load OpenChemLib 2D editor");
      });

    return () => {
      cancelled = true;
      setReady(false);
      const editor = editorRef.current;
      editorRef.current = null;
      oclRef.current = null;
      if (editor && !editor.isDestroyed) {
        try {
          editor.removeOnChangeListener();
          editor.destroy();
        } catch {
          // Ignore teardown errors during React StrictMode double-mount
        }
      }
      if (hostRef.current) {
        hostRef.current.innerHTML = "";
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready || !editorRef.current || !oclRef.current) return;
    if (lastLoadedSeqRef.current === loadSeq) return;
    lastLoadedSeqRef.current = loadSeq;

    const editor = editorRef.current;
    const OCL = oclRef.current;
    if (editor.isDestroyed) return;

    const target = smiles.trim();
    suppressRef.current = true;
    try {
      const mol = target ? OCL.Molecule.fromSmiles(target) : new OCL.Molecule(0, 0);
      editor.setMolecule(mol);
      onChangeRef.current(extractInfo(mol));
    } catch (e) {
      onChangeRef.current({
        smiles: target,
        molfile: "",
        formula: "",
        mw: null,
        atomCount: 0,
        error: e instanceof Error ? `Invalid SMILES: ${e.message}` : "Invalid SMILES",
      });
    } finally {
      suppressRef.current = false;
    }
  }, [ready, loadSeq, smiles]);

  return (
    <div
      className={`relative w-full h-[440px] rounded-xl overflow-hidden border ${
        darkCanvas ? "border-slate-700 bg-[#0b1220]" : "border-slate-400 bg-white"
      }`}
    >
      <div
        className={`w-full h-full bg-white ${
          darkCanvas ? "[filter:invert(0.92)_hue-rotate(180deg)]" : ""
        }`}
      >
        <div ref={hostRef} className="w-full h-full" aria-label="OpenChemLib 2D structure editor" />
      </div>

      {!ready && !loadErr && (
        <div className="absolute inset-0 bg-[#0b1220]/90 flex items-center justify-center gap-2 text-cyan-200 text-xs">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading OpenChemLib 2D editor...</span>
        </div>
      )}

      {loadErr && (
        <div className="absolute inset-0 bg-slate-950/95 flex items-center justify-center p-4 text-center text-rose-200 text-xs">
          <span>Could not initialize 2D editor: {loadErr}</span>
        </div>
      )}
    </div>
  );
};
