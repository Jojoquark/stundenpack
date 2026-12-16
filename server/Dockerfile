FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium chromium-driver git ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN git clone -q https://github.com/SchmueI/Schulmanager-API.git \
 && git -C Schulmanager-API checkout -q dbde00e4e36f5513b397447ef0707bbbbd1e8d48
COPY app.py .
ENV CHROME_BIN=/usr/bin/chromium SM_DATA=/data PORT=8787
VOLUME /data
EXPOSE 8787
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT}"]
