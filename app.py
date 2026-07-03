from src.data_loader import load_all_documents
from src.vector_store import FaissVectorStore
from src.search import RAGSearch
# Call the whole pipeline
if __name__ == "__main__":
    
    #docs = load_all_documents("data")
    store = FaissVectorStore("faiss_store")
    #store.build_from_documents(docs)
    store.load()
    rag_search = RAGSearch()
    response = rag_search.search_and_summarize("What is Boltzmann in deep learning?", top_k = 3)
    print(response)