"""Gunicorn runtime limits for a single-process, I/O-concurrent Render service."""
workers = 1
worker_class = "gthread"
threads = 4
timeout = 150
graceful_timeout = 30
keepalive = 5
