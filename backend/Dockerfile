FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        fonts-crosextra-caladea \
        fonts-crosextra-carlito \
        fonts-dejavu \
        fonts-liberation \
        ffmpeg \
        libreoffice \
        libreoffice-impress \
        poppler-utils \
    && rm -rf /var/lib/apt/lists/*

COPY install-audiveris.sh /tmp/install-audiveris.sh
RUN sh /tmp/install-audiveris.sh && rm /tmp/install-audiveris.sh
ENV TESSDATA_PREFIX=/opt/audiveris/tessdata

COPY pyproject.toml ./
COPY app ./app
RUN pip install --no-cache-dir --upgrade pip \
    && pip install --no-cache-dir -e ".[dev]"

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && python -m app.scripts.seed_demo && uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload"]
