from fastapi import FastAPI

app = FastAPI(
    title="Ding Dang Crochet API",
    description="Backend API for E-commerce website",
    version="1.0.0"
)

@app.get("/")
def health_check():
    return {
        "status": "success",
        "message": "Welcome to Ding Dang Crochet API!",
        "environment": "development"
    }