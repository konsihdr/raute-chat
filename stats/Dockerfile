# Winziger Nutzungs-Collector — nur Python-Stdlib, Speicher via SQLite.
FROM python:3.12-alpine
WORKDIR /app
COPY collector.py .
ENV STATS_DB=/data/stats.db STATS_PORT=8000
EXPOSE 8000
CMD ["python3", "collector.py"]
