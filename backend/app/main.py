from fastapi import FastAPI

app = FastAPI(title="FoodRush API", version="0.1.0", docs_url="/api/docs")


@app.get("/health")
@app.get("/api/v1/health")
async def health():
    return {"status": "ok", "db": "ok"}
