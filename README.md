# Mutual Fund Factor Analysis Dashboard

Streamlit app converted from the Google Colab dashboard.

## Features

- Individual mutual fund analysis
- Portfolio construction with up to 10 funds
- Portfolio weights must total 100%
- Common month-end history for portfolio funds
- CAPM / FF3 / FF4 / FF5 / FF6
- Factor exposure table
- Factor exposure bar chart with coefficient and significance level
- 1/2/3/5/7/10-year rolling regressions
- Portfolio cumulative return chart

## Run locally

```bash
pip install -r requirements.txt
streamlit run app.py
```

## New front end

`web/` is a redesign of Prism as a custom site: a small FastAPI JSON API
(`web/server.py`) over the same analysis in `core/`, and a static site in
`web/site/` with no build step. Every tool is rebuilt:

| Page | Path |
|---|---|
| Home: the spectrum of Nifty strategy index returns | `/` |
| Compare indices | `/compare/` |
| Factor analysis (any mutual fund, six factors) | `/factor/` |
| Drawdowns (up to six indices or funds) | `/drawdowns/` |
| Efficient frontier (with a history slider and track record) | `/frontier/` |
| Try to time (game) | `/try-to-time/` |
| Can you handle it? (game) | `/handle-it/` |

The two games reuse `static/try-to-time.html` and `static/handle-it.html`;
the server re-dresses them in the night palette when it serves them
(`/play/...`). `/sky/` keeps an alternative night-sky home page.

```bash
uvicorn web.server:app --port 8600
```

The Dockerfile runs this site. During the image build,
`python -m web.smoke_test` starts it and requests a few pages; if any
of them errors, the build fails and the live revision is left as it is.
