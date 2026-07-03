"""
Human-oriented descriptions for RAG pipeline controls.
Diagram steps + form sections + parameter metadata for GET /pipeline/parameters.
"""

from typing import Any, Dict, List

# Top-of-page flow (visual diagram)
DIAGRAM_STEPS: List[Dict[str, str]] = [
    {
        "id": "load",
        "label": "Load documents",
        "blurb": "Bring files into the app",
    },
    {
        "id": "embed",
        "label": "Chunking and Embedding",
        "blurb": "Split text into chunks, then embed into vectors",
    },
    {
        "id": "store",
        "label": "Vector store",
        "blurb": "Save vectors for fast search",
    },
    {
        "id": "retrieve",
        "label": "Retrieve & answer",
        "blurb": "Find relevant chunks and reply",
    },
]

# Collapsible sections below the diagram (order matches the flow)
FORM_SECTIONS: List[Dict[str, str]] = [
    {
        "id": "load",
        "title": "Load documents",
        "subtitle": "Upload the files your team will ask questions about.",
    },
    {
        "id": "embed",
        "title": "Chunking & embeddings",
        "subtitle": "Controls how text is split and converted into searchable meaning.",
    },
    {
        "id": "store",
        "title": "Storing in the vector database",
        "subtitle": "Chunks are indexed locally (FAISS). Rebuild after you change options above.",
    },
    {
        "id": "retrieve",
        "title": "Retrieval & answering",
        "subtitle": "How many passages to fetch, how much context to give the model, and how creative its wording can be.",
    },
]


def pipeline_parameters() -> List[Dict[str, Any]]:
    return [
        {
            "id": "chunk_size",
            "section_id": "embed",
            "technical_key": "chunk_size",
            "label": "Passage size",
            "hint": "Smaller = pinpoint quotes; larger = more surrounding context.",
            "tooltip": (
                "Your documents are split into passages before they are stored. "
                "Smaller passages help the system quote very specific sentences; "
                "larger passages help when answers need a full paragraph of context. "
                "If answers feel cut off, try slightly larger passages."
            ),
            "control": "slider",
            "min": 200,
            "max": 2000,
            "step": 100,
            "default": 1000,
            "unit": "characters (approx.)",
        },
        {
            "id": "chunk_overlap",
            "section_id": "embed",
            "technical_key": "chunk_overlap",
            "label": "Passage overlap",
            "hint": "Shared words between neighbors so ideas on boundaries are not lost.",
            "tooltip": (
                "Neighboring passages can share a few words so important ideas that fall on a boundary "
                "are not split awkwardly. Too much overlap stores similar text twice; too little can miss "
                "the edges of tables or bullet lists."
            ),
            "control": "slider",
            "min": 0,
            "max": 500,
            "step": 50,
            "default": 200,
            "unit": "characters (approx.)",
        },
        {
            "id": "embedding_model",
            "section_id": "embed",
            "technical_key": "embedding_model",
            "label": "Embedding model",
            "hint": "How text is turned into vectors for similarity search.",
            "tooltip": (
                "This chooses the internal model that turns text into numbers the search can compare. "
                "A lighter option runs faster and uses less memory; a heavier one can better capture nuance "
                "for difficult or technical writing."
            ),
            "control": "select",
            "default": "all-MiniLM-L6-v2",
            "options": [
                {
                    "value": "all-MiniLM-L6-v2",
                    "label": "Balanced — fast and reliable",
                    "description": "Good default for most handbooks, policies, and FAQs.",
                },
                {
                    "value": "all-mpnet-base-v2",
                    "label": "Richer meaning — slower",
                    "description": "Better when wording is subtle or highly technical.",
                },
            ],
        },
        {
            "id": "top_k",
            "section_id": "retrieve",
            "technical_key": "top_k",
            "label": "Passages to retrieve",
            "hint": "More = broader context; fewer = tighter focus on best matches.",
            "tooltip": (
                "When someone asks a question, the system retrieves the most similar passages from your files. "
                "A higher number pulls in extra background, which helps for wide questions but can add noise. "
                "A lower number keeps focus on the strongest matches."
            ),
            "control": "slider",
            "min": 1,
            "max": 12,
            "step": 1,
            "default": 5,
            "unit": "passages",
        },
        {
            "id": "max_context_chars",
            "section_id": "retrieve",
            "technical_key": "max_context_chars",
            "label": "Context size for the answer",
            "hint": "Caps how much retrieved text is passed to the language model.",
            "tooltip": (
                "After retrieval, passages are joined into a single context string for the model. "
                "A smaller cap forces the model to rely on fewer words (often sharper, but easier to miss details). "
                "A larger cap includes more evidence but can dilute focus or hit model limits. "
                "This does not require rebuilding the index."
            ),
            "control": "slider",
            "min": 1500,
            "max": 20000,
            "step": 500,
            "default": 8000,
            "unit": "characters",
        },
        {
            "id": "temperature",
            "section_id": "retrieve",
            "technical_key": "temperature",
            "label": "Answer creativity",
            "hint": "Lower = stick closely to sources; higher = more varied phrasing",
            "tooltip": (
                "Temperature controls randomness in the language model’s word choices. "
                "Low values produce steadier, more literal answers; higher values can rephrase more freely. "
                "It only applies when GROQ_API_KEY is set and an answer is generated — retrieval itself is unchanged."
            ),
            "control": "slider",
            "min": 0,
            "max": 1,
            "step": 0.1,
            "default": 0.2,
            "unit": "",
        },
    ]


def defaults_from_parameters() -> Dict[str, Any]:
    out: Dict[str, Any] = {}
    for p in pipeline_parameters():
        out[p["technical_key"]] = p["default"]
    return out
