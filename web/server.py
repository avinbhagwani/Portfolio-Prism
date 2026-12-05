"""
PRISM's new front end: a small JSON API over the existing analysis in
core/, plus the static site in web/site/.

Run locally:
    uvicorn web.server:app --port 8600 --reload

The analysis code is shared with the Streamlit app, so numbers match.
core/ caches with st.cache_data, which works without a Streamlit
runtime (it falls back to an in-memory cache).
"""

import logging
import math
from pathlib import Path

import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles

from core import fbi_metrics as fm

logging.getLogger("streamlit").setLevel(logging.ERROR)

SITE = Path(__file__).resolve().parent / "site"
BENCHMARK = "NIFTY 500"
PERIODS = {"1": 1, "3": 3, "5": 5, "10": 10, "max": None}

app = FastAPI(title="PRISM", docs_url=None, redoc_url=None)


@app.on_event("startup")
def _start_index_refresh():
    """Same as app.py: serve the bundled CSV at once, and swap in fresh
    BigQuery index data from a background thread when it arrives."""
    from core.index_data import start_background_refresh
    start_background_refresh()


def _num(x, digits=2):
    """JSON-safe float (NaN/inf become null)."""
    if x is None:
        return None
    x = float(x)
    return None if math.isnan(x) or math.isinf(x) else round(x, digits)


def _universe():
    u = fm.equity_universe()
    return u[["indexName", "display", "indexCategory"]]


def _check(names):
    known = set(_universe()["indexName"])
    bad = [n for n in names if n not in known]
    if bad:
        raise HTTPException(404, f"Unknown index: {', '.join(bad)}")


@app.get("/api/indices")
def indices():
    """Every comparable equity index, for the pickers."""
    u = _universe()
    return {
        "asOf": fm.as_of_date().strftime("%Y-%m-%d"),
        "benchmark": BENCHMARK,
        "indices": [
            {"name": r.indexName, "display": r.display,
             "group": fm.short_category(r.indexCategory)}
            for r in u.itertuples()
        ],
    }


@app.get("/api/spectrum")
def spectrum(years: int = Query(5, ge=1, le=20)):
    """
    Annual return of every strategy index with full history over the
    trailing `years`: the lines of the home page spectrum.
    """
    u = _universe()
    names = u.loc[u["indexCategory"] == "Strategy Indices", "indexName"].tolist()
    levels = fm.levels_to_as_of(names + [BENCHMARK])
    end = levels.index.max()
    start = end - pd.DateOffset(years=years)
    window = levels.ffill().loc[start:end]
    display = dict(zip(u["indexName"], u["display"]))
    lines = []
    for n in window.columns:
        s = window[n].dropna()
        # only indices that existed for the whole window
        if s.empty or s.index[0] > start + pd.Timedelta(days=10):
            continue
        lines.append({"name": n, "display": display.get(n, n),
                      "cagr": _num(fm.cagr(s)), "vol": _num(fm.volatility(window[[n]]).iloc[0]),
                      "benchmark": n == BENCHMARK})
    lines = [l for l in lines if l["cagr"] is not None]
    lines.sort(key=lambda l: l["cagr"])
    return {"years": years, "start": window.index.min().strftime("%Y-%m-%d"),
            "end": end.strftime("%Y-%m-%d"), "lines": lines}


@app.get("/api/compare")
def compare(a: str, b: str, bench: str = BENCHMARK, period: str = "5"):
    """Two indices against a benchmark: headline stats and growth of ₹1 lakh."""
    if period not in PERIODS:
        raise HTTPException(400, "period must be 1, 3, 5, 10 or max")
    names = list(dict.fromkeys([a, b, bench]))
    _check(names)
    levels = fm.levels_to_as_of(names)
    window, start, shortened = fm.common_window(levels, PERIODS[period])
    table = fm.stats_table(window, names, bench)
    display = dict(zip(_universe()["indexName"], _universe()["display"]))

    monthly = window.resample("ME").last()
    monthly.iloc[0] = window.iloc[0]            # start the curve on the first day
    growth = monthly / monthly.iloc[0] * 1e5

    series = []
    for n in names:
        col = table[n]
        ep = fm.worst_episode(window[n])
        series.append({
            "name": n, "display": display.get(n, n), "benchmark": n == bench,
            "cagr": _num(col["Annual return"]), "vol": _num(col["Volatility"]),
            "worstFall": _num(col["Worst fall"]),
            "worstFrom": ep["peak"].strftime("%Y-%m-%d"),
            "worstTo": ep["trough"].strftime("%Y-%m-%d"),
            "recovered": ep["recovery"].strftime("%Y-%m-%d") if ep["recovery"] is not None else None,
            "upCapture": _num(col["Upside capture"], 0), "downCapture": _num(col["Downside capture"], 0),
            "growth": [_num(v, 0) for v in growth[n].tolist()],
        })
    return {
        "start": start.strftime("%Y-%m-%d"), "end": window.index.max().strftime("%Y-%m-%d"),
        "years": PERIODS[period], "shortened": bool(shortened),
        "dates": [d.strftime("%Y-%m-%d") for d in growth.index],
        "series": series,
    }


# ---------------------------------------------------------------------
# The sky: every strategy and broad index as a star, and the factor
# "spectrum" of any one of them.
# ---------------------------------------------------------------------

# constellations: the first keyword in this order that appears in a name
FAMILIES = [
    ("Low volatility", r"LOW[- ]VOLATILITY"),
    ("Momentum", r"MOMENTUM"),
    ("Value", r"VALUE"),
    ("Quality", r"QUALITY"),
    ("Alpha", r"ALPHA"),
    ("Equal weight", r"EQUAL"),
]
SIZE_FAMILY = "Market size"     # broad-market indices: large, mid, small


def _family(name, category):
    import re
    for fam, pat in FAMILIES:
        if re.search(pat, name):
            return fam
    return SIZE_FAMILY if category == "Broad Market Indices" else None


@app.get("/api/sky")
def sky(years: int = Query(5, ge=1, le=20)):
    """Strategy and broad-market indices with return and volatility over the
    trailing `years`: x is risk, y is return."""
    u = _universe()
    u = u[u["indexCategory"].isin(["Strategy Indices", "Broad Market Indices"])]
    levels = fm.levels_to_as_of(u["indexName"].tolist())
    end = levels.index.max()
    start = end - pd.DateOffset(years=years)
    window = levels.ffill().loc[start:end]
    stars = []
    for r in u.itertuples():
        s = window[r.indexName].dropna() if r.indexName in window else pd.Series(dtype=float)
        if s.empty or s.index[0] > start + pd.Timedelta(days=10):
            continue                                  # not alive for the whole window
        c, v = _num(fm.cagr(s)), _num(fm.volatility(window[[r.indexName]]).iloc[0])
        if c is None or v is None:
            continue
        stars.append({"name": r.indexName, "display": r.display, "cagr": c, "vol": v,
                      "family": _family(r.indexName, r.indexCategory),
                      "benchmark": r.indexName == BENCHMARK})
    return {"years": years, "start": window.index.min().strftime("%Y-%m-%d"),
            "end": end.strftime("%Y-%m-%d"), "stars": stars}


MAKEUP_MODEL = "ff6"
_makeup_cache = {}


@app.get("/api/makeup")
def makeup(name: str):
    """What an index is made of: its six-factor exposures over its whole
    history (Newey-West p-values), and how much the factors explain."""
    _check([name])
    from core.index_data import data_source
    if _makeup_cache.get("_source") != data_source():     # fresh index data: refit
        _makeup_cache.clear()
        _makeup_cache["_source"] = data_source()
    if name in _makeup_cache:
        return _makeup_cache[name]
    from core.analysis import fit
    s = fm.levels_to_as_of([name])[name].dropna()
    res = fit((fm.monthly_returns(s.to_frame())[name] * 100).rename(name), MAKEUP_MODEL)
    if res is None:
        raise HTTPException(422, "Not enough history to measure this index's factors.")
    m, data = res["model"], res["data"]
    out = {
        "name": name, "r2": _num(m.rsquared * 100, 0),
        "alpha": _num(m.params["const"] * 12), "alphaP": _num(m.pvalues["const"], 4),
        "start": data.index.min().strftime("%Y-%m-%d"), "end": data.index.max().strftime("%Y-%m-%d"),
        "months": len(data),
        "factors": {f: {"beta": _num(m.params[f]), "p": _num(m.pvalues[f], 4)} for f in res["factors"]},
    }
    _makeup_cache[name] = out
    return out


# ---------------------------------------------------------------------
# Factor analysis: any mutual fund, split into the six factors.
# ---------------------------------------------------------------------

FUND_YEARS = {"3": 3, "5": 5, "10": 10, "all": None}
ROLL_MONTHS = 36


def _plan_rank(name):
    """Direct growth plans first: they are what most people mean."""
    n = name.lower()
    return (0 if "direct" in n else 1) + (0 if "growth" in n else 2) + (3 if "idcw" in n or "dividend" in n else 0)


_names = {}


def _fund_name(code):
    """The scheme's full name, from mfapi.in's latest-NAV record."""
    if code not in _names:
        import requests
        try:
            r = requests.get(f"https://api.mfapi.in/mf/{code}/latest", timeout=15)
            r.raise_for_status()
            _names[code] = r.json().get("meta", {}).get("scheme_name")
        except Exception:
            return None
    return _names[code]


@app.get("/api/funds")
def funds(q: str = Query(..., min_length=3, max_length=80)):
    """Fund plans whose name contains `q` (mfapi.in search)."""
    from core.data import search_funds
    rows = search_funds(q)
    rows.sort(key=lambda r: (_plan_rank(r["name"]), r["name"]))
    return {"funds": rows[:40]}


@app.get("/api/fund")
def fund(code: str = Query(..., pattern=r"^\d{3,7}$"), years: str = "all"):
    """A fund's six-factor fit over its history (or the last `years`),
    with 95% ranges, plus rolling three-year exposures."""
    if years not in FUND_YEARS:
        raise HTTPException(400, "years must be 3, 5, 10 or all")
    from core.analysis import fit, rolling
    from core.data import fetch_fund_history, get_monthly_returns, month_end_dates

    hist = fetch_fund_history(code)
    if hist.empty:
        raise HTTPException(502, "Couldn't load this fund's NAV history from mfapi.in. Try again in a minute.")
    dates = month_end_dates(hist)
    if len(dates) < 2:
        raise HTTPException(422, "This fund doesn't have enough history yet.")
    end = dates[-1]
    start = dates[0]
    if FUND_YEARS[years]:
        start = max(start, end - pd.DateOffset(years=FUND_YEARS[years]))
    rets = get_monthly_returns(code, start, end)
    res = fit(rets, MAKEUP_MODEL)
    if res is None:
        raise HTTPException(422, "Not enough months where this fund and the factor data overlap. "
                                 "Try a longer period.")
    m, data, factors = res["model"], res["data"], res["factors"]

    def term(k, scale=1):
        return {"beta": _num(m.params[k] * scale, 3), "se": _num(m.bse[k] * scale, 3),
                "p": _num(m.pvalues[k], 4)}

    roll = None
    if len(data) >= ROLL_MONTHS + 6:
        rdf = rolling(data, tuple(factors), ROLL_MONTHS)
        if rdf is not None and not rdf.empty:
            keys = factors + ["Alpha"]
            roll = {"months": ROLL_MONTHS, "dates": [d.strftime("%Y-%m-%d") for d in rdf.index],
                    "series": {k: {"beta": [_num(v * (12 if k == "Alpha" else 1), 3) for v in rdf[k]],
                                   "se": [_num(v * (12 if k == "Alpha" else 1), 3) for v in rdf[f"{k}_SE"]],
                                   "p": [_num(v, 4) for v in rdf[f"{k}_P"]]} for k in keys}}

    # growth of the fund vs. the market factor over the fitted months
    g_fund = (1 + data["Fund_Return"] / 100).cumprod() * 1e5
    g_mkt = (1 + data["MKT"] / 100).cumprod() * 1e5
    years_n = len(data) / 12
    name = _fund_name(code)
    return {
        "code": code, "name": name,
        "start": data.index.min().strftime("%Y-%m-%d"), "end": data.index.max().strftime("%Y-%m-%d"),
        "months": len(data), "firstNav": dates[0].strftime("%Y-%m-%d"),
        "r2": _num(m.rsquared * 100, 1),
        "alpha": term("const", 12),
        "factors": {f: term(f) for f in factors},
        "cagr": _num(((g_fund.iloc[-1] / 1e5) ** (1 / years_n) - 1) * 100),
        "marketCagr": _num(((g_mkt.iloc[-1] / 1e5) ** (1 / years_n) - 1) * 100),
        "rolling": roll,
    }


# ---------------------------------------------------------------------
# Drawdowns: how far any mix of indices and funds fell, and for how long.
# ---------------------------------------------------------------------

DD_YEARS = {"3": 3, "5": 5, "10": 10, "max": None}
DD_MAX = 6


def _clean_nav(s):
    """Drop one-day NAV glitches (a 25%+ jump that fully reverses next day)."""
    s = s.dropna()
    s = s[s > 0]
    jump = s.pct_change().abs() > 0.25
    back = (s.shift(-1) / s.shift(1) - 1).abs() < 0.05
    return s[~(jump & back)]


def _fund_label(name, code):
    if not name:
        return f"Scheme {code}"
    low = name.lower()
    return name.split(" - ")[0].strip() + (" (Direct)" if "direct" in low else " (Regular)" if "regular" in low else "")


def _iso(d):
    return d.strftime("%Y-%m-%d") if d is not None else None


@app.get("/api/drawdowns")
def drawdowns(s: list[str] = Query(...), period: str = "max"):
    """Falls from the previous high for up to six series. Each `s` is
    'index:NAME' or 'fund:CODE'; all share one window."""
    from core.data import fetch_fund_history
    from core.index_analytics import find_drawdown_episodes
    if period not in DD_YEARS:
        raise HTTPException(400, "period must be 3, 5, 10 or max")
    picks = list(dict.fromkeys(s))[:DD_MAX]
    display = dict(zip(_universe()["indexName"], _universe()["display"]))
    idx = [p.split(":", 1)[1] for p in picks if p.startswith("index:")]
    _check(idx)
    lv = fm.levels_to_as_of(idx) if idx else None
    cols, meta = {}, []
    for p in picks:
        kind, key = p.split(":", 1) if ":" in p else ("", p)
        if kind == "index":
            ser = lv[key].dropna()
            ser = ser[ser.index.dayofweek < 5]
            label = display.get(key, key)
        elif kind == "fund" and key.isdigit():
            df = fetch_fund_history(key)
            if df.empty:
                raise HTTPException(502, f"Couldn't load the NAV history of scheme {key} from mfapi.in. Try again in a minute.")
            ser = _clean_nav(df.set_index("date")["nav"].astype(float))
            label = _fund_label(_fund_name(key), key)
        else:
            raise HTTPException(400, f"Not a series: {p}")
        cols[p] = ser
        meta.append({"id": p, "kind": kind, "key": key, "label": label})
    levels = pd.concat(cols, axis=1).sort_index()
    end = min(levels[c].last_valid_index() for c in levels.columns)
    start = max(levels[c].first_valid_index() for c in levels.columns)
    if DD_YEARS[period]:
        start = max(start, end - pd.DateOffset(years=DD_YEARS[period]))
    levels = levels.loc[start:end]
    weekly_idx = levels.resample("W-FRI").last().index
    out = []
    for m in meta:
        ser = levels[m["id"]].dropna()
        dd = ser / ser.cummax() - 1
        eps = find_drawdown_episodes(ser.to_frame("x"), "x", top_n=10_000)
        for e in eps:
            e["under"] = ((e["recovery_date"] or end) - e["peak_date"]).days
        wk = dd.resample("W-FRI").min().reindex(weekly_idx)
        out.append({**m,
                    "now": _num(dd.iloc[-1] * 100, 1),
                    "below10": _num((dd <= -0.10).mean() * 100, 0),
                    "longest": max((e["under"] for e in eps), default=0),
                    "bigFalls": sum(1 for e in eps if e["depth_pct"] <= -20),
                    "dd": [_num(v * 100, 1) for v in wk.values],
                    "episodes": [{"depth": _num(e["depth_pct"], 1), "peak": _iso(e["peak_date"]),
                                  "trough": _iso(e["trough_date"]), "recovered": _iso(e["recovery_date"]),
                                  "fallDays": (e["trough_date"] - e["peak_date"]).days, "underDays": e["under"]}
                                 for e in eps[:8] if e["depth_pct"] <= -2]})
    return {"start": _iso(levels.index.min()), "end": _iso(end),
            "dates": [_iso(d) for d in weekly_idx], "series": out}


# ---------------------------------------------------------------------
# Efficient frontier: the best mix of factor indices for a window, and
# what happened next.
# ---------------------------------------------------------------------

def _frontier_mod():
    from core import frontier as F
    return F


@app.get("/api/frontier")
def frontier_window(lookback: int = Query(5, ge=3, le=10), fwd: int = Query(3, ge=1, le=7), end: str = None):
    F = _frontier_mod()
    names = tuple(F.FACTOR_SET)
    rets, _ = F.monthly_returns(names)
    ends = F.window_end_options(rets, lookback)
    if not ends:
        raise HTTPException(422, "Not enough history for that look-back.")
    e = ends[-1]
    if end:
        want = pd.Timestamp(end) + pd.offsets.MonthEnd(0)
        e = min(ends, key=lambda d: abs((d - want).days))
    i = rets.index.get_loc(e)
    start = rets.index[i - lookback * 12 + 1]
    out = F.analyse_window(names, start, e, fwd, None)
    display = dict(zip(_universe()["indexName"], _universe()["display"]))

    def mix(k):
        w = out["weights"][k]
        r_, v_ = out["mix"][k]
        return {"w": [_num(x, 4) for x in w], "ret": _num(r_), "risk": _num(v_), "sharpe": _num(out["sharpe_in"][k])}

    pts = out["points"]
    res = {
        "lookback": lookback, "fwd": fwd, "ends": [_iso(d) for d in ends],
        "start": _iso(out["start"]), "end": _iso(out["end"]), "rf": _num(out["rf"]),
        "names": list(names), "displays": [display.get(n, n) for n in names],
        "frontier": [[_num(r.risk), _num(r.ret)] for r in out["frontier"].itertuples()],
        "cloud": [[_num(r.risk, 1), _num(r.ret, 1)] for r in out["cloud"].sample(min(500, len(out["cloud"])), random_state=1).itertuples()],
        "points": [{"name": n, "display": display.get(n, n), "risk": _num(pts.loc[n, "risk"]), "ret": _num(pts.loc[n, "ret"]),
                    "benchmark": n == F.BENCHMARK} for n in pts.index],
        "mixes": {k: mix(k) for k in ("best", "low", "equal")},
        "benchSharpe": _num(out["sharpe_in"]["bench"]),
        "fwdMonths": out["fwd_months"], "fwdFull": bool(out["fwd_full"]),
    }
    if "fwd" in out:
        fw = out["fwd"]
        g_idx = fw["best"]["growth"].index
        res["next"] = {
            "start": _iso(out["fwd_start"]), "end": _iso(out["fwd_end"]),
            "dates": [_iso(d) for d in g_idx],
            "series": {k: {"cagr": _num(v["cagr"]), "vol": _num(v["vol"]), "worst": _num(v["worst"]),
                           "sharpe": _num(v["sharpe"]),
                           "growth": [_num(x * 1e5, 0) for x in v["growth"].values]} for k, v in fw.items()},
            "landed": {k: [_num(v[1]), _num(v[0])] for k, v in out["landed"].items()},
            "points": [{"name": n, "risk": _num(out["fwd_points"].loc[n, "risk"]), "ret": _num(out["fwd_points"].loc[n, "ret"])}
                       for n in out["fwd_points"].index],
        }
    return res


@app.get("/api/frontier/track")
def frontier_track(lookback: int = Query(5, ge=3, le=10), fwd: int = Query(3, ge=1, le=7)):
    """Every quarterly window tested the same way: did the best mix beat
    the Nifty 500 over the years that followed?"""
    F = _frontier_mod()
    w, t = F.track_record(tuple(F.FACTOR_SET), lookback, fwd, None)
    return {
        "tests": [{"end": _iso(d), "best": _num(r.best), "low": _num(r.low), "equal": _num(r.equal),
                   "bench": _num(r.bench)} for d, r in t.iterrows()] if not t.empty else [],
        "weights": [{"end": _iso(d), "w": [_num(r[n], 3) for n in F.FACTOR_SET]} for d, r in w.iterrows()] if not w.empty else [],
    }


# ---------------------------------------------------------------------
# The games: the original game pages, re-dressed for the night palette
# and served into an iframe on /try-to-time and /handle-it.
# ---------------------------------------------------------------------

STATIC = Path(__file__).resolve().parent.parent / "static"
_NIGHT = [
    # surfaces and lines
    ("background: #fff", "background: var(--card)"), ('fill="#fff"/>', 'fill="#141C66"/>'),
    ('rx="14" fill="#fff"', 'rx="14" fill="#141C66"'), ('rx="10" fill="#fff"', 'rx="10" fill="#141C66"'),
    ("0 0 0 3px #fff", "0 0 0 3px var(--card)"), (", #fff)", ", var(--card))"),
    ("color: #fff", "color: #0B1040"), (': "#fff"}"', ': "#141C66"}"'),
    ("rgba(255,255,255,.96)", "rgba(24,32,106,.97)"),
    ("--ink: #1B2533", "--ink: #EEF0FF; --card: #121A5C"), ("--ink2: #4A5562", "--ink2: #C3C9F0"),
    ("--muted: #66707B", "--muted: #9AA3D9"), ("--line: #E7EBF0", "--line: #2A3170"), ("--soft: #F6F8FA", "--soft: #0F1650"),
    ("--navy: #1F4E79", "--navy: #9CC2FF"),
    ("--gold: #C9A25A", "--gold: #FFD27A"), ("--good: #2E7D4F", "--good: #5FE0B0"), ("--good: #2E8B57", "--good: #5FE0B0"),
    ("--bad: #B4483C", "--bad: #FF8A7A"), ("--red: #D23F4A", "--red: #FF7A86"), ("--green: #2E8B57", "--green: #5FE0B0"),
    ("--cash: #C08A2E", "--cash: #FFC266"),
]
_HEX = {
    "#1B2533": "#EEF0FF", "#4A5562": "#C3C9F0", "#66707B": "#9AA3D9", "#5F6975": "#9AA3D9",
    "#A3ABB5": "#6C76B8", "#A9B1BA": "#6C76B8", "#9AA6B2": "#7A84C4", "#B9C4CF": "#3A4396",
    "#CBD3DC": "#343D8A", "#C9D5E2": "#343D8A", "#C9D2DC": "#343D8A", "#D5DCE3": "#2F3880", "#E7EBF0": "#2A3170",
    "#EEF3F8": "#161F66", "#F6F8FA": "#0F1650", "#F4F7FA": "#1A2470", "#EAF0F6": "#161F66", "#F2F6FA": "#161F66",
    "#EEF1F4": "#161F66", "#F3F5F7": "#161F66", "#1F4E79": "#9CC2FF", "#173E61": "#C3DAFF", "#2F6FB0": "#7FB2FF",
    "#FBF3E4": "#3A2E3A", "#FBF5EA": "#2E2840", "#FBF1DE": "#3A2E3A", "#8A5F18": "#FFD27A", "#C08A2E": "#FFC266",
    "#E3D2B0": "#6B5A44", "#B8A27A": "#C9AE7E", "#EEF6F0": "#12384A", "#FCEDEE": "#3A1838", "#FBECEC": "#3A1838",
    "#F3EEF7": "#241A5A", "#D23F4A": "#FF7A86", "#BB303B": "#FF95A0", "#2E8B57": "#5FE0B0", "#2E7D4F": "#5FE0B0",
    "#B4483C": "#FF8A7A", "#8E5B9F": "#C79BFF", "#7A4A8C": "#C79BFF", "#2F8F9D": "#5FD3E0", "#5E9A62": "#8FD99A",
}
_RESIZE = """<script>
(() => { const post = () => parent.postMessage({ prismHeight: document.documentElement.scrollHeight }, "*");
  new ResizeObserver(post).observe(document.body); addEventListener("load", post); post(); })();
</script>"""


def _night(html, light=False):
    """Dress a game for the site: night colours (or its own light ones),
    the site's font, and the height reporter."""
    import re
    for a, b in ([] if light else _NIGHT):
        html = html.replace(a, b)
    # white shapes in the drawings become card-coloured (white text stays)
    if not light:
        html = re.sub(r'(<(?:rect|circle|path|ellipse|polygon)\b[^>]*?)fill="#fff(?:fff)?"', r'\1fill="#141C66"', html, flags=re.I)
        html = re.sub(r"#[0-9A-Fa-f]{6}\b", lambda m: _HEX.get(m.group(0).upper(), m.group(0)), html)
        html = re.sub(r"rgba\(20,\s*30,\s*50,\s*\.(\d+)\)", lambda m: f"rgba(2,4,26,.{int(m.group(1)) * 4 if int(m.group(1)) < 25 else 99})", html)
        html = re.sub(r"rgba\(27,\s*37,\s*51,", "rgba(2,4,26,", html)
    # single quotes: some of these sit inside JavaScript strings (canvas fonts)
    html = html.replace("Inter, system-ui", "'IBM Plex Sans Condensed', system-ui").replace('font-family="Inter, sans-serif"',
                                                                                         'font-family="IBM Plex Sans Condensed, sans-serif"')
    html = html.replace("<style>", '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Condensed:wght@400;500;600;700&display=swap">\n<style>', 1)
    return html.replace("</body>", _RESIZE + "</body>")


def _game(name, data, theme="dark"):
    from fastapi.responses import HTMLResponse
    html = (STATIC / name).read_text(encoding="utf-8").replace("__DATA__", data)
    return HTMLResponse(_night(html, light=theme == "light"))


@app.get("/play/try-to-time")
def play_time(theme: str = "dark"):
    from core.time_game import game_payload
    return _game("try-to-time.html", game_payload(), theme)


@app.get("/play/handle-it")
def play_handle(kind: str = "index", key: str = "NIFTY SMALLCAP 250", theme: str = "dark"):
    from core.handle_game import payload
    if kind == "index":
        _check([key])
        label = dict(zip(_universe()["indexName"], _universe()["display"])).get(key, key)
    elif kind == "fund" and key.isdigit():
        label = _fund_label(_fund_name(key), key)
    else:
        raise HTTPException(400, "kind must be index or fund")
    try:
        data = payload(kind, key, label)
    except LookupError:
        raise HTTPException(502, "Couldn't download this fund's NAV history just now. Try again in a minute.")
    if data is None:
        raise HTTPException(422, "Not enough history for this one. Pick something with a few years of data.")
    return _game("handle-it.html", data, theme)


@app.get("/api/handle-presets")
def handle_presets():
    from core.handle_game import PRESETS
    return {"presets": PRESETS}


# ---------- writing: articles and notes from Substack ----------

# Which tool an article is about, so the reader can offer it
RELATED = [
    (("fama", "factor analysis", "factor model"), "/factor/",
     "Run a factor analysis on any Indian mutual fund"),
    (("nifty", "factor index", "smart beta", "momentum", "index"), "/compare/",
     "Compare Nifty factor and strategy indices"),
    (("drawdown", "crash", "fall"), "/drawdowns/", "See how far indices and funds fell"),
]


def _clean_html(body):
    """Substack's own article HTML, minus scripts, inline handlers and its
    subscribe widgets (the page has its own)."""
    import re
    body = re.sub(r"<(script|style|iframe|form)\b.*?</\1\s*>", "", body, flags=re.S | re.I)
    body = re.sub(r"\s+on\w+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", "", body, flags=re.I)
    body = re.sub(r"href\s*=\s*([\"'])\s*javascript:[^\"']*\1", 'href="#"', body, flags=re.I)
    return body


def _iso(d):
    return d.isoformat() if d else None


@app.get("/api/writing")
def writing():
    from core import substack as sb
    posts, perr = sb.load_posts()
    notes, nerr = sb.load_notes()
    return {
        "substack": sb.tracked(sb.SUBSTACK_URL, "list-open"),
        "subscribe": sb.tracked(sb.SUBSCRIBE_URL, "list-subscribe"),
        "notesUrl": sb.tracked(sb.NOTES_URL, "notes-all"),
        "postsError": perr, "notesError": nerr,
        "posts": [{"slug": p.slug, "title": p.title, "subtitle": p.subtitle, "date": _iso(p.date),
                   "minutes": p.read_minutes, "cover": p.cover} for p in posts],
        "notes": [{"html": sb.note_html(n.body), "date": _iso(n.date), "url": sb.tracked(n.url, "note"),
                   "image": n.images[0] if n.images else None,
                   "likes": n.likes, "restacks": n.restacks, "replies": n.replies} for n in notes],
    }


@app.get("/api/writing/post")
def writing_post(slug: str = Query(..., max_length=200)):
    from core import substack as sb
    posts, _ = sb.load_posts()
    post = next((p for p in posts if p.slug == slug), None)
    if post is None:
        raise HTTPException(404, "That article isn't on the Substack any more.")
    body = post.body_html
    if not body:
        try:
            body = sb.load_body(post.slug)
        except Exception:
            body = ""
    excerpt, remaining = sb.preview(body) if body else ("", post.words)
    cover_id = post.cover.rsplit("/", 1)[-1][:40] if post.cover else ""
    text = f"{post.title} {post.subtitle}".lower()
    related = next(({"href": href, "label": label} for keys, href, label in RELATED
                    if any(k in text for k in keys)), None)
    return {
        "slug": post.slug, "title": post.title, "subtitle": post.subtitle, "date": _iso(post.date),
        "minutes": post.read_minutes,
        "cover": post.cover if post.cover and cover_id not in body else None,
        "html": _clean_html(excerpt),
        "remainingMinutes": max(1, round(remaining / 230)) if remaining else 0,
        "url": sb.tracked(post.url, "continue"),
        "subscribe": sb.tracked(sb.SUBSCRIBE_URL, "reader-subscribe"),
        "related": related,
        "more": [{"slug": p.slug, "title": p.title, "date": _iso(p.date), "minutes": p.read_minutes,
                  "cover": p.cover} for p in posts if p.slug != post.slug][:3],
    }


# old Streamlit page addresses keep working
OLD_PAGES = {
    "factor-analysis": "/factor/", "fbi-intelligence": "/compare/", "drawdown-analysis": "/drawdowns/",
    "efficient-frontier": "/frontier/", "can-you-handle-it": "/handle-it/", "try-to-time": "/try-to-time/",
    "writing": "/writing/", "home": "/",
}
SERVED_BY_SITE = {"try-to-time", "writing"}   # the static site redirects these itself, query kept


def _redirect(to):
    from fastapi.responses import RedirectResponse
    return lambda: RedirectResponse(to, status_code=301)


for _old, _to in OLD_PAGES.items():
    if _old not in SERVED_BY_SITE:
        app.add_api_route(f"/{_old}", _redirect(_to), methods=["GET"], include_in_schema=False)


# the site itself: /, /compare, and its assets
app.mount("/", StaticFiles(directory=SITE, html=True), name="site")
