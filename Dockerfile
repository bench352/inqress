FROM node:24-alpine AS frontend-build
WORKDIR /frontend

# Better caching for npm
COPY frontend/package*.json ./
RUN npm ci --frozen-lockfile --production=false

COPY frontend/ ./
RUN npm run build

FROM python:3.14-slim AS backend-build
COPY --from=ghcr.io/astral-sh/uv:0.13.8 /uv /uvx /bin/
WORKDIR /app

COPY backend/pyproject.toml backend/uv.lock ./

ENV VIRTUAL_ENV=/app/.venv \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1

RUN uv sync --frozen --no-install-project --no-dev --no-cache

COPY backend/src /app/src

FROM python:3.14-slim

ARG APP_VERSION=0.0.0

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    fontconfig \
    libegl1 \
    libgles2 \
    libgl1 \
    libharfbuzz-subset0 \
    libpango-1.0-0 \
    libpangoft2-1.0-0 \
    libxkbcommon0 \
    tzdata-legacy \
    && rm -rf /var/lib/apt/lists/*

COPY --from=backend-build /app/.venv /app/.venv
COPY --from=backend-build /app/src /app/src
COPY --from=frontend-build /frontend/dist /app/frontend

ENV APP_VERSION=${APP_VERSION} \
    PATH="/app/.venv/bin:$PATH" \
    FRONTEND_DIR="/app/frontend" \
    PYTHONUNBUFFERED=1 \
    FONTCONFIG_PATH=/etc/fonts \
    FONTCONFIG_FILE=/etc/fonts/fonts.conf

WORKDIR /app/src
EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -fsS http://localhost:8000/api/health || exit 1

CMD ["python", "main.py"]
