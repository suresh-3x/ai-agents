from langchain_community.document_loaders import PyPDFLoader
from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_community.embeddings import HuggingFaceEmbeddings
from langchain_community.vectorstores import Chroma
from langchain_community.llms import Ollama
from langchain.chains import RetrievalQA
from langchain.prompts import PromptTemplate
import os

def setup_document_qa(pdf_path, model_name="llama2"):
    """
    Set up a document Q&A system using Ollama
    
    Args:
        pdf_path (str): Path to the PDF document
        model_name (str): Ollama model name (e.g., 'llama2', 'mistral', 'codellama')
    """
    
    # 1. Load documents
    print("Loading document...")
    loader = PyPDFLoader(pdf_path)
    documents = loader.load()
    
    # 2. Split documents into chunks
    print("Splitting document into chunks...")
    text_splitter = RecursiveCharacterTextSplitter(
        chunk_size=1000,
        chunk_overlap=200,
        length_function=len,
    )
    texts = text_splitter.split_documents(documents)
    
    # 3. Create embeddings using HuggingFace (free alternative to OpenAI)
    print("Creating embeddings...")
    embeddings = HuggingFaceEmbeddings(
        model_name="all-MiniLM-L6-v2",  # Free embedding model
        model_kwargs={'device': 'cpu'}
    )
    
    # 4. Create vector store
    print("Creating vector store...")
    vectorstore = Chroma.from_documents(
        texts, 
        embeddings,
        persist_directory="./chroma_db"  # Persist the database
    )
    
    # 5. Initialize Ollama LLM
    print(f"Initializing Ollama with model: {model_name}")
    llm = Ollama(
        model=model_name,  # Use your preferred Ollama model
        temperature=0.1,
        # base_url="http://localhost:11434"  # Default Ollama URL
    )
    
    # 6. Create custom prompt template
    prompt_template = """Use the following pieces of context to answer the question at the end. 
    If you don't know the answer, just say that you don't know, don't try to make up an answer.

    Context:
    {context}

    Question: {question}
    
    Answer:"""
    
    PROMPT = PromptTemplate(
        template=prompt_template, 
        input_variables=["context", "question"]
    )
    
    # 7. Create retrieval-based QA chain
    qa_chain = RetrievalQA.from_chain_type(
        llm=llm,
        chain_type="stuff",
        retriever=vectorstore.as_retriever(
            search_type="similarity",
            search_kwargs={"k": 3}  # Retrieve top 3 most similar chunks
        ),
        return_source_documents=True,
        chain_type_kwargs={"prompt": PROMPT}
    )
    
    return qa_chain, vectorstore

def ask_question(qa_chain, question):
    """
    Ask a question to the document Q&A system
    
    Args:
        qa_chain: The initialized QA chain
        question (str): Question to ask
    """
    print(f"\nQuestion: {question}")
    print("Processing...")
    
    result = qa_chain({"query": question})
    
    print(f"\nAnswer: {result['result']}")
    
    # Print source documents (optional)
    if 'source_documents' in result:
        print(f"\nSources used:")
        for i, doc in enumerate(result['source_documents']):
            print(f"Source {i+1}: Page {doc.metadata.get('page', 'Unknown')}")
            print(f"Content preview: {doc.page_content[:100]}...")
    
    return result

def main():
    # Configuration
    PDF_PATH = "company_handbook.pdf"  # Change this to your PDF path
    MODEL_NAME = "llama3.1"  # Change to your preferred Ollama model
    
    # Available Ollama models (you need to pull them first):
    # llama2, llama2:13b, mistral, codellama, neural-chat, etc.
    
    try:
        # Setup the Q&A system
        qa_chain, vectorstore = setup_document_qa(PDF_PATH, MODEL_NAME)
        
        print("\n" + "="*50)
        print("Document Q&A System Ready!")
        print("="*50)
        
        # Interactive Q&A loop
        while True:
            question = input("\nEnter your question (or 'quit' to exit): ")
            
            if question.lower() in ['quit', 'exit', 'q']:
                break
                
            ask_question(qa_chain, question)
        
        print("Goodbye!")
        
    except Exception as e:
        print(f"Error: {e}")
        print("\nMake sure:")
        print("1. Ollama is installed and running")
        print("2. You have pulled the required model: ollama pull llama2")
        print("3. The PDF file exists at the specified path")

if __name__ == "__main__":
    main()
