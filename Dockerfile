# Stage 1: Build MolLab frontend production bundle
FROM node:22-slim AS frontend-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY frontend/ ./
RUN npm run build

# Stage 2: Python runtime serving FastAPI + built SPA (CPU baseline; optional GPU packages installable separately)
FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    MOLLAB_DATA_DIR=/data \
    PORT=8003

WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends curl libexpat1 libxrender1 libxext6 && rm -rf /var/lib/apt/lists/*

COPY backend/ /app/backend/
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir -r /app/backend/requirements.txt

COPY --from=frontend-build /app/frontend/dist /app/frontend/dist

RUN useradd --create-home --shell /bin/bash mollab && \
    mkdir -p /data && \
    chown -R mollab:mollab /app /data

USER mollab

VOLUME ["/data"]
EXPOSE 8003

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8003/api/health || exit 1

WORKDIR /app/backend
CMD ["python", "-u", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8003"]
