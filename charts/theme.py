"""
Colours for the matplotlib Quilt (charts/quilt_chart.py), the one chart
still drawn with matplotlib. Every other chart is Vega-Lite and takes its
colours from charts/fbi_vega.py.
"""

# Fixed colour assignment for the Quilt tab (up to 7 indices) — flat,
# high-contrast colours with black text on every one, matching the
# classic printed "asset allocation quilt" style. Chosen to be easy to
# tell apart at a glance: warm/cool and light/dark are both varied.
QUILT_COLORS = [
    "#3FA8A4",  # teal
    "#C48CB0",  # mauve
    "#AFC6EA",  # light blue
    "#8FC67A",  # green
    "#F0AE68",  # peach/orange
    "#F5D547",  # gold
    "#8C9EB8",  # slate blue-grey (7th, for when all 7 slots are used)
]
