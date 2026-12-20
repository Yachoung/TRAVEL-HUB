# 只放 Python 環境；程式和設定從 NAS 資料夾掛進 /app，改程式不用重建映像
FROM python:3.12-slim
COPY requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt
ENV LANG=C.UTF-8 PYTHONIOENCODING=utf-8 PYTHONUNBUFFERED=1 TZ=Asia/Taipei
WORKDIR /app
CMD ["python", "/app/photo_sorter.py", "--config", "/app/config.json"]
