import json
import os
import shutil
from typing import List, Tuple

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator, model_validator

from backend.pipeline_params import DIAGRAM_STEPS, FORM_SECTIONS, pipeline_parameters
from src.data_loader import load_all_documents
from src.vector_store import FaissVectorStore

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
load_dotenv(os.path.join(ROOT_DIR, ".env"))

app = FastAPI(title="RAG Builder API")

try:
    from backend.auth import router as auth_router

    app.include_router(auth_router, prefix="/auth")
except Exception:
    pass

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

UPLOAD_DIR = os.path.join(ROOT_DIR, "data", "uploads")
PERSIST_DIR = os.path.join(ROOT_DIR, "faiss_store")
MANIFEST_PATH = os.path.join(PERSIST_DIR, "manifest.json")

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(PERSIST_DIR, exist_ok=True)


def _build_context_limited(sources: list, top_k: int, max_chars: int) -> Tuple[str, bool]:
    """Join retrieved passages up to max_chars; avoid splitting when a single passage fits."""
    sep = "\n\n---\n\n"
    chunks: List[str] = []
    length = 0
    truncated = False
    for s in sources[:top_k]:
        text = s.get("text") or ""
        if not text:
            continue
        overhead = len(sep) if chunks else 0
        if length + overhead + len(text) <= max_chars:
            chunks.append(text)
            length += overhead + len(text)
            continue
        room = max_chars - length - overhead
        if room > 1:
            take = min(len(text), room - 1)
            chunks.append(text[:take] + ("…" if len(text) > take else ""))
            truncated = len(text) > take
        else:
            truncated = bool(chunks)
        break
    return sep.join(chunks), truncated


class IngestBody(BaseModel):
    chunk_size: int = Field(1000, ge=200, le=2000)
    chunk_overlap: int = Field(200, ge=0, le=500)
    embedding_model: str = "all-MiniLM-L6-v2"

    @field_validator("embedding_model")
    @classmethod
    def allowed_models(cls, v: str) -> str:
        allowed = {"all-MiniLM-L6-v2", "all-mpnet-base-v2"}
        if v not in allowed:
            raise ValueError("Unsupported embedding option")
        return v

    @model_validator(mode="after")
    def overlap_smaller_than_chunk(self):
        if self.chunk_overlap >= self.chunk_size:
            self.chunk_overlap = max(0, self.chunk_size - 50)
        return self


class QueryBody(BaseModel):
    question: str = Field(..., min_length=1, max_length=4000)
    top_k: int = Field(5, ge=1, le=12)
    max_context_chars: int = Field(8000, ge=500, le=25000)
    temperature: float = Field(0.2, ge=0.0, le=1.0)


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/pipeline/parameters")
async def get_pipeline_parameters():
    return {
        "diagram": DIAGRAM_STEPS,
        "sections": FORM_SECTIONS,
        "parameters": pipeline_parameters(),
    }


@app.post("/upload")
async def upload_files(files: List[UploadFile] = File(...)):
    saved_files = []
    try:
        for upload in files:
            dest_path = os.path.join(UPLOAD_DIR, upload.filename)
            with open(dest_path, "wb") as f:
                shutil.copyfileobj(upload.file, f)
            saved_files.append(dest_path)
        return JSONResponse({"status": "saved", "files": saved_files})
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


@app.post("/ingest")
async def ingest(body: IngestBody):
    """
    Build or rebuild the vector index from files in data/uploads using the given pipeline settings.
    """
    try:
        docs = load_all_documents(UPLOAD_DIR)
        if not docs:
            return JSONResponse(
                {
                    "status": "no_files",
                    "message": "No documents found. Upload files first, then rebuild.",
                }
            )

        store = FaissVectorStore(
            persist_dir=PERSIST_DIR,
            embedding_model=body.embedding_model,
            chunk_size=body.chunk_size,
            chunk_overlap=body.chunk_overlap,
        )
        store.index = None
        store.metadata = []
        store.build_from_documents(docs)

        manifest = {
            "embedding_model": body.embedding_model,
            "chunk_size": body.chunk_size,
            "chunk_overlap": body.chunk_overlap,
        }
        with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
            json.dump(manifest, f)

        return JSONResponse(
            {
                "status": "ingested",
                "message": f"Knowledge rebuilt from {len(docs)} document(s).",
                "num_documents": len(docs),
                "persist_dir": PERSIST_DIR,
            }
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


@app.post("/query")
async def query_knowledge(body: QueryBody):
    faiss_path = os.path.join(PERSIST_DIR, "faiss.index")
    meta_path = os.path.join(PERSIST_DIR, "metadata.pkl")
    if not (os.path.exists(faiss_path) and os.path.exists(meta_path)):
        raise HTTPException(
            status_code=400,
            detail="No knowledge base yet. Upload documents and click rebuild first.",
        )

    embedding_model = "all-MiniLM-L6-v2"
    manifest: dict = {}
    if os.path.isfile(MANIFEST_PATH):
        try:
            with open(MANIFEST_PATH, encoding="utf-8") as f:
                manifest = json.load(f)
                embedding_model = manifest.get("embedding_model", embedding_model)
        except Exception:
            manifest = {}

    try:
        store = FaissVectorStore(
            persist_dir=PERSIST_DIR,
            embedding_model=embedding_model,
            chunk_size=1000,
            chunk_overlap=200,
        )
        store.load()
        raw = store.query(body.question, top_k=body.top_k)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e

    sources = []
    for r in raw:
        text = (r.get("metadata") or {}).get("text", "")
        if text:
            sources.append({"text": text.strip()[:1200], "distance": float(r.get("distance", 0))})

    context_text, context_truncated = _build_context_limited(sources, body.top_k, body.max_context_chars)

    note = None
    answer = None
    llm_model_used = None
    groq_key = os.getenv("GROQ_API_KEY")
    if groq_key and sources and context_text.strip():
        try:
            from langchain_groq import ChatGroq

            llm_model_used = os.getenv("GROQ_MODEL", "llama-3.1-8b-instant")
            llm = ChatGroq(
                groq_api_key=groq_key,
                model_name=llm_model_used,
                temperature=body.temperature,
            )
            prompt = (
                f"Answer the question using only the context. If the context is insufficient, say so.\n\n"
                f"Question: {body.question}\n\nContext:\n{context_text}\n\nAnswer:"
            )
            response = llm.invoke([prompt])
            answer = response.content
        except Exception:
            note = "Could not generate a summary (check GROQ_API_KEY). Showing passages only."
    elif not sources:
        answer = "We did not find strong matches in your documents for that question."
    else:
        note = "Showing matching passages. Add GROQ_API_KEY to your .env for an auto-written answer."

    index_parameters = {
        "embedding_model": manifest.get("embedding_model", embedding_model),
        "chunk_size": manifest.get("chunk_size"),
        "chunk_overlap": manifest.get("chunk_overlap"),
        "vector_backend": "faiss_flat_l2",
    }

    distances = [s["distance"] for s in sources if s.get("distance") is not None]
    retrieval_metadata = {
        "top_k_requested": body.top_k,
        "passages_returned": len(sources),
        "distances_l2": distances,
        "embedding_model_for_query": embedding_model,
        "max_context_chars": body.max_context_chars,
        "context_chars_used": len(context_text),
        "context_truncated": context_truncated,
        "temperature": body.temperature,
        "how_to_interpret": (
            "Smaller L2 distance usually means a closer match in vector space. "
            "top_k and max_context_chars shape what evidence the model sees; temperature shapes wording (with an LLM). "
            "chunk_size, chunk_overlap, and embedding_model only change after you rebuild the index."
        ),
    }

    return JSONResponse(
        {
            "question": body.question,
            "query_parameters": {
                "top_k": body.top_k,
                "max_context_chars": body.max_context_chars,
                "temperature": body.temperature,
            },
            "index_parameters": index_parameters,
            "retrieval_metadata": retrieval_metadata,
            "sources": sources,
            "answer": answer,
            "note": note,
            "llm_model": llm_model_used,
        }
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("backend.app:app", host="0.0.0.0", port=8000, reload=True)
