from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Dict, Any, List, Optional
import json
from pathlib import Path
import re

router = APIRouter(prefix="/api/v1/test-suite", tags=["TestSuite"])

REPO_ROOT = Path(__file__).resolve().parents[2]
CONFIGS_DIR = REPO_ROOT / "test_suite_configs"
REPORTS_DIR = REPO_ROOT / "reports" / "test_suite"


def _safe_segment(value: str, fallback: str = "report") -> str:
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "_", str(value or "").strip())
    return cleaned.strip(".") or fallback

class ExportPayloadRequest(BaseModel):
    config: Dict[str, Any]
    telemetryBuffer: List[Dict[str, Any]]
    userObservations: Dict[str, Any]
    testResults: Dict[str, Any]

@router.get("/configs")
def list_test_configs():
    if not CONFIGS_DIR.exists() or not CONFIGS_DIR.is_dir():
        return {"configs": [], "configs_dir": str(CONFIGS_DIR)}
    files = [p.name for p in CONFIGS_DIR.iterdir() if p.is_file() and p.suffix == ".json"]
    return {"configs": sorted(files), "configs_dir": str(CONFIGS_DIR)}

@router.get("/configs/{filename}")
def get_test_config(filename: str):
    safe_name = Path(filename).name
    if safe_name != filename or not safe_name.endswith(".json"):
        raise HTTPException(status_code=400, detail="Invalid config filename")
    filepath = (CONFIGS_DIR / safe_name).resolve()
    if filepath.parent != CONFIGS_DIR.resolve() or not filepath.is_file():
        raise HTTPException(status_code=404, detail="Config file not found")
    with filepath.open("r", encoding="utf-8") as f:
        data = json.load(f)
    return data

@router.post("/export-validation")
def export_validation_report(payload: ExportPayloadRequest):
    title = str(payload.config.get("title", "Test Experiment"))
    suite_id = _safe_segment(payload.config.get("suite_id", "CUSTOM"), fallback="CUSTOM")
    generated_at = datetime.now(timezone.utc).isoformat()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    export_id = f"VAL-{suite_id}-{stamp}"

    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    md_path = REPORTS_DIR / f"{export_id}.md"
    json_path = REPORTS_DIR / f"{export_id}.json"

    report_bundle = {
        "export_id": export_id,
        "generated_at_utc": generated_at,
        "repo_root": str(REPO_ROOT),
        "title": title,
        "suite_id": suite_id,
        "config": payload.config,
        "telemetry_sample_count": len(payload.telemetryBuffer),
        "user_observations": payload.userObservations,
        "test_results": payload.testResults,
    }

    md_lines = [
        f"# Validation Report: {title}",
        "",
        f"- **Export ID:** `{export_id}`",
        f"- **Suite ID:** `{suite_id}`",
        f"- **Generated (UTC):** `{generated_at}`",
        f"- **Telemetry Samples:** `{len(payload.telemetryBuffer)}`",
        "",
        "## Test Results",
        "```json",
        json.dumps(payload.testResults, indent=2),
        "```",
        "",
        "## User Observations",
        "```json",
        json.dumps(payload.userObservations, indent=2),
        "```",
    ]

    md_path.write_text("\n".join(md_lines), encoding="utf-8")
    json_path.write_text(json.dumps(report_bundle, indent=2), encoding="utf-8")

    return {
        "status": "success",
        "simulated": False,
        "message": f"Validation report written for {suite_id}",
        "export_id": export_id,
        "timestamp": generated_at,
        "markdown_path": str(md_path),
        "json_path": str(json_path),
        "telemetry_sample_count": len(payload.telemetryBuffer),
    }