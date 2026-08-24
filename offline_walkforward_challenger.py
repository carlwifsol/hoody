from __future__ import annotations

import csv
import hashlib
import json
import os
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import precision_score, recall_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import RobustScaler


PROJECT_ROOT = Path(__file__).resolve().parent
STORAGE_DIR = PROJECT_ROOT / "storage"
REPORT_DIR = STORAGE_DIR / "research_reports"
REPORT_DIR.mkdir(parents=True, exist_ok=True)

CSV_CANDIDATES = [
    STORAGE_DIR / "candidate_outcomes.csv",
    PROJECT_ROOT / "candidate_outcomes.csv",
]

DB_CANDIDATES = [
    STORAGE_DIR / "candidate_observations.db",
]

TARGET_ALIASES = [
    "hit_2x_300s",
    "hit_200x_300s",
]

PEAK_300_ALIASES = [
    "peak_multiple_300s",
]

SAFE_FEATURES = [
    "entry_market_cap_usd",
    "buy_sol_total_30s",
    "wallet_to_buy_ratio_30s",
    "buy_sol_median_30s",
    "n_distinct_wallets_30s",
    "capital_density_sol",
    "n_buys_30s",
    "buy_sol_avg_30s",
    "acceleration_ratio",
    "wallet_dispersion",
]

FORWARD_COLUMNS = {
    "price_30s",
    "price_60s",
    "price_120s",
    "price_180s",
    "price_300s",
    "peak_price_180s",
    "trough_price_180s",
    "peak_multiple_180s",
    "trough_multiple_180s",
    "peak_price_300s",
    "trough_price_300s",
    "peak_multiple_300s",
    "trough_multiple_300s",
    "hit_125x_180s",
    "hit_150x_180s",
    "hit_200x_180s",
    "hit_125x_300s",
    "hit_150x_300s",
    "hit_200x_300s",
    "hit_2x_300s",
    "entry_edge_label",
    "labeled_timestamp",
}

THRESHOLDS = [
    0.01,
    0.02,
    0.03,
    0.05,
    0.075,
    0.10,
    0.15,
    0.20,
    0.25,
    0.30,
    0.40,
    0.50,
    0.60,
    0.70,
    0.80,
    0.90,
]


def utc_from_epoch(value: Any) -> str | None:
    try:
        value = float(value)
        if not np.isfinite(value) or value <= 0:
            return None
        return datetime.fromtimestamp(value, tz=timezone.utc).isoformat()
    except (TypeError, ValueError, OSError):
        return None


def json_default(value: Any) -> Any:
    if isinstance(value, (np.integer,)):
        return int(value)
    if isinstance(value, (np.floating,)):
        return float(value)
    if isinstance(value, (np.bool_,)):
        return bool(value)
    if pd.isna(value):
        return None
    return str(value)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def discover_csv_sources() -> list[dict[str, Any]]:
    sources = []
    for path in CSV_CANDIDATES:
        if not path.exists():
            continue
        try:
            with path.open("r", encoding="utf-8-sig", newline="") as handle:
                header = next(csv.reader(handle), [])
            sources.append(
                {
                    "path": str(path.relative_to(PROJECT_ROOT)),
                    "bytes": path.stat().st_size,
                    "sha256": sha256_file(path),
                    "columns": header,
                }
            )
        except Exception as exc:
            sources.append(
                {
                    "path": str(path.relative_to(PROJECT_ROOT)),
                    "error": repr(exc),
                }
            )
    return sources


def inspect_sqlite_read_only(path: Path) -> dict[str, Any]:
    result: dict[str, Any] = {
        "path": str(path.relative_to(PROJECT_ROOT)),
        "bytes": path.stat().st_size,
        "tables": [],
    }

    if not path.exists():
        result["missing"] = True
        return result

    uri = f"file:{path.as_posix()}?mode=ro"
    try:
        with sqlite3.connect(uri, uri=True) as connection:
            tables = pd.read_sql_query(
                """
                SELECT name, sql
                FROM sqlite_master
                WHERE type = 'table'
                  AND name NOT LIKE 'sqlite_%'
                ORDER BY name
                """,
                connection,
            )

            for _, table in tables.iterrows():
                table_name = str(table["name"])
                quoted_name = '"' + table_name.replace('"', '""') + '"'
                columns = pd.read_sql_query(
                    f"PRAGMA table_info({quoted_name})",
                    connection,
                )
                count = pd.read_sql_query(
                    f"SELECT COUNT(*) AS n FROM {quoted_name}",
                    connection,
                )
                result["tables"].append(
                    {
                        "name": table_name,
                        "create_sql": table["sql"],
                        "row_count": int(count.loc[0, "n"]),
                        "columns": columns.to_dict(orient="records"),
                    }
                )
    except Exception as exc:
        result["error"] = repr(exc)

    return result


def load_canonical_csv() -> tuple[pd.DataFrame, Path]:
    existing = [path for path in CSV_CANDIDATES if path.exists()]
    if not existing:
        raise FileNotFoundError(
            "No candidate_outcomes.csv found in project root or storage/."
        )

    ranked: list[tuple[int, float, Path]] = []
    for path in existing:
        ranked.append((path.stat().st_size, path.stat().st_mtime, path))

    _, _, canonical_path = max(ranked)
    frame = pd.read_csv(canonical_path, low_memory=False)
    return frame, canonical_path


def normalize_binary(series: pd.Series) -> pd.Series:
    numeric = pd.to_numeric(series, errors="coerce")
    normalized = pd.Series(np.nan, index=series.index, dtype="float64")
    normalized.loc[numeric == 0] = 0.0
    normalized.loc[numeric == 1] = 1.0

    text = series.astype(str).str.strip().str.lower()
    normalized.loc[text.isin(["true", "yes", "y"])] = 1.0
    normalized.loc[text.isin(["false", "no", "n"])] = 0.0
    return normalized


def resolve_target_column(columns: pd.Index) -> str | None:
    for name in TARGET_ALIASES:
        if name in columns:
            return name
    return None


def resolve_peak_column(columns: pd.Index) -> str | None:
    for name in PEAK_300_ALIASES:
        if name in columns:
            return name
    return None


def row_metrics(y_true: pd.Series, selected: pd.Series) -> dict[str, Any]:
    y = pd.to_numeric(y_true, errors="coerce").fillna(0).astype(int)
    mask = pd.Series(selected, index=y.index).fillna(False).astype(bool)

    selected_count = int(mask.sum())
    positive_selected = int(y[mask].sum())
    positive_total = int(y.sum())

    return {
        "selected_count": selected_count,
        "positive_count_selected": positive_selected,
        "hit_2x_300s_rate": (
            positive_selected / selected_count if selected_count else None
        ),
        "precision": (
            precision_score(y, mask.astype(int), zero_division=0)
            if selected_count
            else None
        ),
        "recall": recall_score(y, mask.astype(int), zero_division=0),
        "positive_total_in_fold": positive_total,
    }


def current_alpha_selection(frame: pd.DataFrame) -> pd.Series | None:
    if "alpha_selected" not in frame.columns:
        return None
    return normalize_binary(frame["alpha_selected"]).fillna(0).astype(int).eq(1)


def build_folds(n_rows: int, n_splits: int = 4) -> list[tuple[np.ndarray, np.ndarray]]:
    if n_rows < 100:
        return []

    minimum_train = max(50, int(n_rows * 0.40))
    remaining = n_rows - minimum_train
    if remaining < n_splits:
        return []

    test_size = remaining // n_splits
    folds = []

    for fold_index in range(n_splits):
        test_start = minimum_train + (fold_index * test_size)
        test_end = (
            n_rows
            if fold_index == n_splits - 1
            else minimum_train + ((fold_index + 1) * test_size)
        )
        if test_end <= test_start:
            continue
        folds.append(
            (
                np.arange(0, test_start),
                np.arange(test_start, test_end),
            )
        )

    return folds


def analyze_label_consistency(
    frame: pd.DataFrame,
    target_col: str | None,
    peak_col: str | None,
) -> dict[str, Any]:
    report: dict[str, Any] = {
        "target_column": target_col,
        "peak_multiple_column": peak_col,
    }

    if target_col is None:
        report["status"] = "TARGET_300S_MISSING"
        report["detail"] = (
            "No hit_2x_300s or hit_200x_300s field exists. "
            "No 300-second challenger may be trained."
        )
        return report

    target = normalize_binary(frame[target_col])
    report["invalid_target_values"] = int(target.isna().sum())
    report["target_positive"] = int((target == 1).sum())
    report["target_negative"] = int((target == 0).sum())

    if peak_col is None:
        report["status"] = "TARGET_PRESENT_PEAK_MULTIPLE_300S_MISSING"
        report["detail"] = (
            "The 300-second target exists but cannot be reconciled "
            "against peak_multiple_300s."
        )
        return report

    peak = pd.to_numeric(frame[peak_col], errors="coerce")
    expected = pd.Series(np.nan, index=frame.index, dtype="float64")
    expected.loc[peak.notna()] = (peak.loc[peak.notna()] >= 2.0).astype(float)

    comparable = target.notna() & expected.notna()
    mismatches = int((target.loc[comparable] != expected.loc[comparable]).sum())

    report["comparable_rows"] = int(comparable.sum())
    report["mismatch_count"] = mismatches
    report["status"] = (
        "CONSISTENT"
        if mismatches == 0 and comparable.sum() > 0
        else "INCONSISTENT"
    )
    return report


def audit_frame(frame: pd.DataFrame) -> dict[str, Any]:
    timestamp_col = (
        "snapshot_timestamp"
        if "snapshot_timestamp" in frame.columns
        else None
    )

    missingness = []
    for column in frame.columns:
        missing_count = int(frame[column].isna().sum())
        missingness.append(
            {
                "column": column,
                "missing_count": missing_count,
                "missing_pct": round(
                    (missing_count / len(frame) * 100.0) if len(frame) else 0.0,
                    6,
                ),
            }
        )

    duplicate_mint_count = (
        int(frame.duplicated(subset=["mint"], keep=False).sum())
        if "mint" in frame.columns
        else None
    )

    duplicate_mint_snapshot_count = (
        int(
            frame.duplicated(
                subset=["mint", "snapshot_timestamp"],
                keep=False,
            ).sum()
        )
        if {"mint", "snapshot_timestamp"}.issubset(frame.columns)
        else None
    )

    chronology = {}
    if timestamp_col:
        timestamps = pd.to_numeric(frame[timestamp_col], errors="coerce")
        chronology = {
            "timestamp_column": timestamp_col,
            "missing_or_invalid_timestamp_count": int(
                timestamps.isna().sum() + (timestamps <= 0).sum()
            ),
            "minimum_epoch": (
                float(timestamps.dropna().min())
                if not timestamps.dropna().empty
                else None
            ),
            "maximum_epoch": (
                float(timestamps.dropna().max())
                if not timestamps.dropna().empty
                else None
            ),
            "minimum_utc": (
                utc_from_epoch(timestamps.dropna().min())
                if not timestamps.dropna().empty
                else None
            ),
            "maximum_utc": (
                utc_from_epoch(timestamps.dropna().max())
                if not timestamps.dropna().empty
                else None
            ),
            "non_monotonic_rows_in_export_order": int(
                (timestamps.diff() < 0).sum()
            ),
        }

    leaked_columns_present = sorted(FORWARD_COLUMNS.intersection(frame.columns))
    safe_features_present = [
        column for column in SAFE_FEATURES if column in frame.columns
    ]

    return {
        "row_count": int(len(frame)),
        "column_count": int(len(frame.columns)),
        "columns": list(frame.columns),
        "missingness_by_feature": missingness,
        "duplicate_mint_rows": duplicate_mint_count,
        "duplicate_mint_snapshot_rows": duplicate_mint_snapshot_count,
        "chronological_range": chronology,
        "safe_32s_features_present": safe_features_present,
        "safe_32s_features_missing": [
            column for column in SAFE_FEATURES if column not in frame.columns
        ],
        "forward_outcome_columns_excluded_from_model": leaked_columns_present,
        "leakage_assessment": {
            "status": "SAFE_FEATURE_ALLOWLIST_ENFORCED",
            "detail": (
                "The challenger uses only SAFE_FEATURES. Every known "
                "post-snapshot outcome field is excluded from X."
            ),
        },
    }


def run_walkforward(
    frame: pd.DataFrame,
    target_col: str,
) -> tuple[list[dict[str, Any]], pd.DataFrame]:
    required = ["snapshot_timestamp", target_col] + SAFE_FEATURES
    missing_required = [column for column in required if column not in frame.columns]
    if missing_required:
        raise ValueError(
            "Cannot run challenger. Missing required columns: "
            + ", ".join(missing_required)
        )

    work = frame.copy()
    work["_target"] = normalize_binary(work[target_col])
    work["_snapshot_timestamp"] = pd.to_numeric(
        work["snapshot_timestamp"],
        errors="coerce",
    )

    for feature in SAFE_FEATURES:
        work[feature] = pd.to_numeric(work[feature], errors="coerce")

    work = work[
        work["_target"].isin([0.0, 1.0])
        & work["_snapshot_timestamp"].notna()
        & (work["_snapshot_timestamp"] > 0)
    ].copy()

    work = work.sort_values(
        ["_snapshot_timestamp", "mint"]
        if "mint" in work.columns
        else ["_snapshot_timestamp"],
        kind="mergesort",
    ).reset_index(drop=True)

    if work["_target"].nunique() < 2:
        raise ValueError("Target has only one class after audit filtering.")

    folds = build_folds(len(work))
    if not folds:
        raise ValueError(
            "Not enough chronological rows for the configured walk-forward folds."
        )

    baseline = current_alpha_selection(work)
    fold_rows: list[dict[str, Any]] = []

    for fold_number, (train_idx, test_idx) in enumerate(folds, start=1):
        train = work.iloc[train_idx]
        test = work.iloc[test_idx]

        y_train = train["_target"].astype(int)
        y_test = test["_target"].astype(int)

        if y_train.nunique() < 2:
            fold_rows.append(
                {
                    "fold": fold_number,
                    "status": "SKIPPED_SINGLE_CLASS_TRAIN",
                    "train_rows": int(len(train)),
                    "test_rows": int(len(test)),
                    "train_positive": int(y_train.sum()),
                    "test_positive": int(y_test.sum()),
                }
            )
            continue

        model = Pipeline(
            steps=[
                ("imputer", SimpleImputer(strategy="median")),
                ("scaler", RobustScaler()),
                (
                    "model",
                    LogisticRegression(
                        class_weight="balanced",
                        max_iter=2000,
                        solver="liblinear",
                        random_state=42,
                    ),
                ),
            ]
        )

        model.fit(train[SAFE_FEATURES], y_train)
        probability = model.predict_proba(test[SAFE_FEATURES])[:, 1]

        fold_meta = {
            "fold": fold_number,
            "status": "COMPLETE",
            "train_rows": int(len(train)),
            "test_rows": int(len(test)),
            "train_positive": int(y_train.sum()),
            "test_positive": int(y_test.sum()),
            "train_start_utc": utc_from_epoch(train["_snapshot_timestamp"].iloc[0]),
            "train_end_utc": utc_from_epoch(train["_snapshot_timestamp"].iloc[-1]),
            "test_start_utc": utc_from_epoch(test["_snapshot_timestamp"].iloc[0]),
            "test_end_utc": utc_from_epoch(test["_snapshot_timestamp"].iloc[-1]),
        }

        if baseline is not None:
            baseline_metrics = row_metrics(
                y_test,
                baseline.iloc[test_idx].reset_index(drop=True),
            )
            fold_rows.append(
                {
                    **fold_meta,
                    "selector": "stored_current_alpha_selected",
                    "threshold": None,
                    **baseline_metrics,
                }
            )

        for threshold in THRESHOLDS:
            selection = pd.Series(probability >= threshold)
            fold_rows.append(
                {
                    **fold_meta,
                    "selector": "logistic_regression_32s",
                    "threshold": threshold,
                    **row_metrics(y_test, selection),
                }
            )

    results = pd.DataFrame(fold_rows)
    return fold_rows, results


def main() -> int:
    run_id = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    json_path = REPORT_DIR / f"candidate_audit_{run_id}.json"
    csv_path = REPORT_DIR / f"walkforward_results_{run_id}.csv"

    report: dict[str, Any] = {
        "run_id": run_id,
        "mode": "READ_ONLY_INPUT_AUDIT_AND_CHALLENGER",
        "input_mutation": False,
        "config_mutation": False,
        "execution_mutation": False,
        "csv_sources": discover_csv_sources(),
        "sqlite_sources": [
            inspect_sqlite_read_only(path)
            for path in DB_CANDIDATES
        ],
    }

    try:
        frame, canonical_csv = load_canonical_csv()
        report["canonical_csv"] = str(canonical_csv.relative_to(PROJECT_ROOT))
        report["dataset_audit"] = audit_frame(frame)

        target_col = resolve_target_column(frame.columns)
        peak_col = resolve_peak_column(frame.columns)
        report["target_label_consistency"] = analyze_label_consistency(
            frame,
            target_col,
            peak_col,
        )

        if target_col is None:
            report["walkforward_status"] = "NOT_RUN_TARGET_300S_MISSING"
            report["next_required_schema"] = [
                "price_300s",
                "peak_multiple_300s",
                "hit_2x_300s or hit_200x_300s",
            ]
        else:
            fold_rows, results = run_walkforward(frame, target_col)
            report["walkforward_status"] = "COMPLETE"
            report["walkforward_feature_allowlist"] = SAFE_FEATURES
            report["walkforward_target"] = target_col
            report["walkforward_fold_count"] = int(
                (results["status"] == "COMPLETE").sum()
            )
            results.to_csv(csv_path, index=False)
            report["walkforward_results_csv"] = str(
                csv_path.relative_to(PROJECT_ROOT)
            )

            if not results.empty:
                complete = results[results["status"] == "COMPLETE"].copy()
                report["walkforward_summary"] = {
                    "rows": int(len(complete)),
                    "selectors": sorted(
                        complete["selector"].dropna().unique().tolist()
                    ),
                    "best_observed_precision_rows": (
                        complete.sort_values(
                            ["precision", "selected_count"],
                            ascending=[False, False],
                            na_position="last",
                        )
                        .head(10)
                        .to_dict(orient="records")
                    ),
                }

    except Exception as exc:
        report["fatal_error"] = repr(exc)

    with json_path.open("w", encoding="utf-8") as handle:
        json.dump(report, handle, indent=2, default=json_default)

    print(f"Audit report: {json_path}")
    if csv_path.exists():
        print(f"Walk-forward results: {csv_path}")

    if report.get("walkforward_status") == "NOT_RUN_TARGET_300S_MISSING":
        print(
            "Walk-forward not run: current dataset has no 300-second "
            "hit_2x target."
        )
        return 2

    if "fatal_error" in report:
        print(f"Audit failed: {report['fatal_error']}")
        return 1

    print("Read-only audit and chronological challenger complete.")
    return 0


if __name__ == "__main__":
    sys.exit(main())