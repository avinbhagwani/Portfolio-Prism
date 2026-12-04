FROM python:3.12-slim

WORKDIR /app

COPY requirements.txt .

RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r requirements.txt

COPY . .

# Pre-compile Python files so the first request after a cold start
# doesn't pay for byte-compiling the app.
RUN python -m compileall -q /app

EXPOSE 8080

# The custom site (web/): a FastAPI API over core/ plus the static pages.
# The Streamlit app (app.py) is still in the image; to go back to it, run
#   streamlit run app.py --server.port=$PORT --server.address=0.0.0.0 --server.headless=true
CMD ["sh", "-c", "uvicorn web.server:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips='*'"]