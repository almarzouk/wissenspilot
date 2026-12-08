# syntax=docker/dockerfile:1
# One image for the API and the worker. The embedding model is downloaded at build
# time so containers start offline and read-only.
FROM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.9 /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY . .
ENV EMBEDDING_CACHE_DIR=/app/models
RUN .venv/bin/python -c "from fastembed import TextEmbedding; TextEmbedding('sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2', cache_dir='/app/models')" \
 && rm -rf var tests .env

FROM python:3.12-slim
ENV PATH=/app/.venv/bin:$PATH PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    EMBEDDING_CACHE_DIR=/app/models STORAGE_DIR=/data/storage HF_HUB_OFFLINE=1 TZ=Europe/Berlin
RUN apt-get update && apt-get install -y --no-install-recommends tzdata && rm -rf /var/lib/apt/lists/* \
 && useradd --uid 10001 --no-create-home app && mkdir -p /data/storage && chown -R app /data
WORKDIR /app
COPY --from=build --chown=root:root /app /app
RUN chmod -R a+rX /app/models
USER app
EXPOSE 8890
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8890", "--proxy-headers", "--forwarded-allow-ips", "*"]
