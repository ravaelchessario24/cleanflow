from __future__ import annotations

import math
import re
from typing import Any


ALLOWED_OPS: frozenset[str] = frozenset(
    {
        "filter_rows",
        "drop_missing_rows",
        "impute_missing",
        "drop_duplicates",
        "handle_outliers",
        "trim_whitespace",
        "string_length",
        "change_case",
        "parse_currency",
        "standardize_date",
        "replace_text",
        "snake_case_headers",
        "rename_column",
        "cast_type",
        "drop_column",
        "split_column",
        "merge_columns",
        "nlp_case_folding",
        "nlp_cleansing",
        "nlp_stopwords",
        "nlp_tokenize",
    }
)

MAX_REGEX_LENGTH = 200

_FILTER_OPERATORS = frozenset(
    {"eq", "neq", "gt", "gte", "lt", "lte", "contains", "not_contains", "is_null", "not_null"}
)
_FILTER_MODES = frozenset({"keep", "drop"})
_IMPUTE_METHODS = frozenset({"median", "mean", "mode", "constant", "ffill", "bfill"})
_DUP_KEEP = frozenset({"first", "last"})
_OUTLIER_METHODS = frozenset({"iqr", "zscore"})
_OUTLIER_ACTIONS = frozenset({"winsorize", "remove"})
_CASE_TYPES = frozenset({"lower", "upper", "title"})
_CAST_TARGETS = frozenset({"int", "float", "str", "datetime", "bool"})
_STOPWORD_LANGS = frozenset({"id", "en", "both"})


def _read_quantifier_end(pattern: str, pos: int) -> tuple[int, bool] | None:
    """
    If a regex quantifier starts at `pos`, return (end_index_exclusive, is_repeating_gt_one).
    Otherwise return None.
    """
    n = len(pattern)
    if pos >= n:
        return None
    ch = pattern[pos]
    if ch in ("+", "*"):
        end = pos + 1
        if end < n and pattern[end] in ("?", "+"):
            end += 1
        return end, True
    if ch == "?":
        end = pos + 1
        if end < n and pattern[end] in ("?", "+"):
            end += 1
        return end, False
    if ch == "{":
        m = re.match(r"\{(\d+)(?:,(\d*))?\}[?+]?", pattern[pos:])
        if m:
            lo = int(m.group(1))
            hi_raw = m.group(2)
            # {n} with n > 1, {n,}, or {n,m} with m > 1 repeats multiple times
            is_rep = (hi_raw is None and lo > 1) or (hi_raw == "") or (
                hi_raw is not None and hi_raw != "" and int(hi_raw) > 1
            )
            return pos + m.end(), is_rep
    return None


def _has_overlapping_alternation(group_body: str) -> bool:
    """
    Detect simple ambiguous alternations like (a|aa) or (a|a) inside a repeating group.
    """
    if "|" not in group_body:
        return False
    # Strip leading non-capturing prefix such as ?:
    body = re.sub(r"^\?:", "", group_body)
    parts = [p for p in body.split("|") if p != ""]
    if len(parts) < 2:
        return False
    for i in range(len(parts)):
        for j in range(i + 1, len(parts)):
            a, b = parts[i], parts[j]
            if a == b or a.startswith(b) or b.startswith(a):
                return True
    return False


def _detect_nested_quantifiers(pattern: str) -> bool:
    """
    Static ReDoS guard: walks the regex respecting escapes and character classes,
    rejecting groups that contain a repeating quantifier (or overlapping alternation)
    and are themselves repeated by an outer quantifier, e.g. (a+)+, (.*)*, ([a-z]+){2,}.
    """
    n = len(pattern)
    i = 0
    in_char_class = False
    # Stack frames: [start_idx_of_body, has_inner_repeating_quantifier]
    stack: list[list[Any]] = []

    while i < n:
        ch = pattern[i]
        if ch == "\\":
            i += 2
            continue
        if in_char_class:
            if ch == "]":
                in_char_class = False
            i += 1
            continue
        if ch == "[":
            in_char_class = True
            i += 1
            if i < n and pattern[i] == "^":
                i += 1
            if i < n and pattern[i] == "]":
                i += 1
            continue
        if ch == "(":
            stack.append([i + 1, False])
            i += 1
            continue
        if ch == ")":
            if stack:
                start_body, inner_rep = stack.pop()
                body = pattern[start_body:i]
                q = _read_quantifier_end(pattern, i + 1)
                outer_rep = bool(q and q[1])
                if outer_rep and (inner_rep or _has_overlapping_alternation(body)):
                    return True
                if stack and (inner_rep or outer_rep):
                    stack[-1][1] = True
                if q:
                    i = q[0]
                    continue
            i += 1
            continue

        q = _read_quantifier_end(pattern, i)
        if q:
            if stack and q[1]:
                stack[-1][1] = True
            i = q[0]
            continue
        i += 1

    return False


def validate_regex_pattern(pattern: str) -> re.Pattern[str]:
    if not isinstance(pattern, str):
        raise ValueError("Regex pattern must be a string.")
    if len(pattern) > MAX_REGEX_LENGTH:
        raise ValueError(
            f"Regex pattern exceeds maximum allowed length of {MAX_REGEX_LENGTH} characters."
        )
    if _detect_nested_quantifiers(pattern):
        raise ValueError(
            "Unsafe regular expression: nested quantifiers or catastrophic backtracking patterns are not allowed."
        )
    try:
        return re.compile(pattern)
    except re.error as exc:
        raise ValueError(f"Invalid regular expression: {exc}") from exc


def validate_step(op: str, params: Any) -> None:
    if not isinstance(op, str) or op not in ALLOWED_OPS:
        raise ValueError(f"Unsupported pipeline operation: {op!r}")
    if not isinstance(params, dict):
        raise ValueError(f"Step parameters for '{op}' must be an object.")

    if op == "filter_rows":
        operator = str(params.get("operator", "eq")).lower()
        mode = str(params.get("mode", "keep")).lower()
        if operator not in _FILTER_OPERATORS:
            raise ValueError(f"Invalid filter_rows operator: {operator!r}")
        if mode not in _FILTER_MODES:
            raise ValueError(f"Invalid filter_rows mode: {mode!r}")
        if operator in ("gt", "gte", "lt", "lte"):
            raw_val = params.get("value", "")
            if raw_val is None or str(raw_val).strip() == "":
                raise ValueError(f"Numeric filter operator '{operator}' requires a numeric value.")
            try:
                num = float(raw_val)
            except (TypeError, ValueError) as exc:
                raise ValueError(
                    f"Numeric filter operator '{operator}' requires a valid number, got {raw_val!r}."
                ) from exc
            if not math.isfinite(num):
                raise ValueError(f"Numeric filter value must be finite, got {raw_val!r}.")

    elif op == "impute_missing":
        method = str(params.get("method", "median")).lower()
        if method not in _IMPUTE_METHODS:
            raise ValueError(f"Invalid impute_missing method: {method!r}")

    elif op == "drop_duplicates":
        keep = str(params.get("keep", "first")).lower()
        if keep not in _DUP_KEEP:
            raise ValueError(f"Invalid drop_duplicates keep mode: {keep!r}")

    elif op == "handle_outliers":
        method = str(params.get("method", "iqr")).lower()
        action = str(params.get("action", "winsorize")).lower()
        if method not in _OUTLIER_METHODS:
            raise ValueError(f"Invalid handle_outliers method: {method!r}")
        if action not in _OUTLIER_ACTIONS:
            raise ValueError(f"Invalid handle_outliers action: {action!r}")

    elif op == "change_case":
        case_type = str(params.get("case_type", "title")).lower()
        if case_type not in _CASE_TYPES:
            raise ValueError(f"Invalid change_case type: {case_type!r}")

    elif op == "replace_text":
        find_str = str(params.get("find", ""))
        use_regex = bool(params.get("regex", False))
        if use_regex and find_str != "":
            validate_regex_pattern(find_str)

    elif op == "cast_type":
        target = str(params.get("target_type", "str")).lower()
        if target not in _CAST_TARGETS:
            raise ValueError(f"Invalid cast_type target: {target!r}")

    elif op == "split_column":
        raw_max = params.get("max_splits", 1)
        try:
            max_splits = int(raw_max)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Invalid split_column max_splits: {raw_max!r}") from exc
        if max_splits < 1 or max_splits > 5:
            raise ValueError("split_column max_splits must be between 1 and 5.")

    elif op == "nlp_stopwords":
        lang_mode = str(params.get("language", "en")).lower()
        if lang_mode not in _STOPWORD_LANGS:
            raise ValueError(f"Invalid nlp_stopwords language: {lang_mode!r}")

    elif op == "nlp_tokenize":
        raw_min = params.get("min_token_len", 2)
        try:
            min_len = int(raw_min)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"Invalid nlp_tokenize min_token_len: {raw_min!r}") from exc
        if min_len < 1 or min_len > 100:
            raise ValueError("nlp_tokenize min_token_len must be between 1 and 100.")


def validate_pipeline_steps(steps: list[dict[str, Any]]) -> None:
    if not isinstance(steps, list):
        raise ValueError("Pipeline steps must be a list.")
    for idx, step in enumerate(steps):
        if not isinstance(step, dict):
            raise ValueError(f"Step #{idx + 1} must be an object.")
        op = step.get("op")
        params = step.get("params") if step.get("params") is not None else {}
        try:
            validate_step(str(op or ""), params)
        except ValueError as exc:
            raise ValueError(f"Step #{idx + 1} ({op}): {exc}") from exc
