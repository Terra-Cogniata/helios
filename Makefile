.PHONY: install run run-api stop clean

PID_FILE := .uvicorn.pid

install:
	uv sync --all-extras

run:
	uv run uvicorn app.main:app --reload --port 8082 & echo $$! > $(PID_FILE)
	@echo "Server started (PID $$(cat $(PID_FILE)))"

run-api:
	uv run uvicorn app.api:api --reload --port 8082 & echo $$! > $(PID_FILE)
	@echo "API server started (PID $$(cat $(PID_FILE)))"

stop:
	@if [ -f $(PID_FILE) ]; then \
		kill $$(cat $(PID_FILE)) 2>/dev/null && echo "Server stopped" || echo "Server not running"; \
		rm -f $(PID_FILE); \
	else \
		echo "No PID file found"; \
	fi

clean:
	find . -type d -name __pycache__ -exec rm -rf {} +
	find . -type f -name '*.pyc' -delete
	rm -f $(PID_FILE)
