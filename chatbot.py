from langchain_community.llms import Ollama
from langchain.memory import ConversationBufferWindowMemory
from langchain.chains import ConversationChain
from langchain.prompts import PromptTemplate
import datetime

def create_chatbot(model_name="llama3.1", memory_k=5):
    """
    Create a conversational chatbot with memory
    
    Args:
        model_name (str): Ollama model to use
        memory_k (int): Number of previous exchanges to remember
    """
    
    # Initialize Ollama LLM
    llm = Ollama(
        model=model_name,
        temperature=0.7,  # Higher temperature for more creative responses
    )
    
    # Create memory to remember conversation history
    memory = ConversationBufferWindowMemory(
        k=memory_k,  # Remember last k exchanges
        return_messages=True
    )
    
    # Custom prompt template for the chatbot
    prompt_template = """You are a helpful AI assistant. You have a friendly, professional personality.
    Be concise but informative. Remember the context of our conversation.

Current conversation:
{history}
Human: {input}
AI Assistant:"""
    
    PROMPT = PromptTemplate(
        input_variables=["history", "input"], 
        template=prompt_template
    )
    
    # Create conversation chain
    conversation = ConversationChain(
        llm=llm,
        memory=memory,
        prompt=PROMPT,
        verbose=False
    )
    
    return conversation

def chat_session():
    """Run an interactive chat session"""
    print("🤖 AI Chatbot with Memory")
    print("Type 'quit' to exit, 'clear' to clear memory\n")
    
    chatbot = create_chatbot()
    
    while True:
        user_input = input("You: ")
        
        if user_input.lower() in ['quit', 'exit', 'q']:
            print("Goodbye! 👋")
            break
        elif user_input.lower() == 'clear':
            chatbot.memory.clear()
            print("Memory cleared! 🧹")
            continue
        
        try:
            response = chatbot.predict(input=user_input)
            print(f"Bot: {response}\n")
        except Exception as e:
            print(f"Error: {e}")

if __name__ == "__main__":
    chat_session()
