"""Reactions & Reactivity Lab Router (Mix Two Reactants, Ertl IFG, Fukui Matchmaker, Quiz)."""

from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool

from ..db import get_mollab_connection
from ..models import (
    FukuiMatchRequest,
    FunctionalGroupRequest,
    ReactionQuizCheckRequest,
    ReactionSimulateRequest,
)
from ..reactions import (
    BUILDING_BLOCK_REAGENTS,
    REACTION_PRESETS,
    REACTION_TEMPLATES,
    analyze_functional_groups,
    check_reaction_quiz,
    list_reaction_quizzes,
    match_fukui_reactivity,
    simulate_reaction,
)

router = APIRouter(prefix="/reactions", tags=["reactions"])


@router.get("/presets", response_model=Dict[str, Any])
def read_reaction_presets():
    return {
        "presets": REACTION_PRESETS,
        "reagents": BUILDING_BLOCK_REAGENTS,
        "templates": [
            {
                "id": t.id,
                "name": t.name,
                "category": t.category,
                "arity": t.arity,
                "conditions": t.conditions,
                "byproduct_label": t.byproduct_label,
                "plain_english": t.plain,
                "chemist_detail": t.chemist,
                "example_a": t.example_a,
                "example_name_a": t.example_name_a,
                "example_b": t.example_b,
                "example_name_b": t.example_name_b,
            }
            for t in REACTION_TEMPLATES
        ],
    }


@router.post("/functional-groups", response_model=Dict[str, Any])
def read_functional_groups(req: FunctionalGroupRequest):
    try:
        return analyze_functional_groups(req.smiles, name=req.name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/simulate", response_model=Dict[str, Any])
def run_reaction_simulation(req: ReactionSimulateRequest):
    conn = get_mollab_connection()
    try:
        return simulate_reaction(
            conn,
            reactant_a=req.reactant_a,
            reactant_b=req.reactant_b,
            name_a=req.name_a,
            name_b=req.name_b,
            reaction_id=req.reaction_id,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()


@router.post("/fukui-match", response_model=Dict[str, Any])
async def run_fukui_match(req: FukuiMatchRequest):
    def _worker():
        conn = get_mollab_connection()
        try:
            return match_fukui_reactivity(
                conn,
                smiles_a=req.smiles_a,
                smiles_b=req.smiles_b,
                name_a=req.name_a,
                name_b=req.name_b,
            )
        finally:
            conn.close()

    try:
        return await run_in_threadpool(_worker)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.get("/quiz", response_model=Dict[str, Any])
def read_reaction_quizzes():
    return {"quizzes": list_reaction_quizzes()}


@router.post("/quiz/check", response_model=Dict[str, Any])
def submit_reaction_quiz(req: ReactionQuizCheckRequest):
    conn = get_mollab_connection()
    try:
        return check_reaction_quiz(conn, req.quiz_id, req.guess)
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        conn.close()
