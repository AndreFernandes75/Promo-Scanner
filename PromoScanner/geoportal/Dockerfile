FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py .
COPY static ./static

RUN useradd --system --no-create-home --shell /usr/sbin/nologin geoportal \
    && chown -R geoportal:geoportal /app

USER geoportal

EXPOSE 8095

CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8095", "--workers", "1", "--proxy-headers", "--forwarded-allow-ips=127.0.0.1"]
