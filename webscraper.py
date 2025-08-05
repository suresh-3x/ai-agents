from langchain_community.llms import Ollama
from langchain.chains.summarize import load_summarize_chain
from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain.prompts import PromptTemplate
from langchain.schema import Document
import requests
from bs4 import BeautifulSoup
import re
from urllib.parse import urljoin, urlparse
import time

class WebContentSummarizer:
    def __init__(self, model_name="llama3.1"):
        """Initialize web content summarizer"""
        self.llm = Ollama(
            model=model_name,
            temperature=0.3,
        )
        
        # Custom summarization prompts
        self.summary_prompt = PromptTemplate(
            template="""Summarize the following web content in a clear, concise manner:

Content:
{text}

Summary:""",
            input_variables=["text"]
        )
        
        self.detailed_prompt = PromptTemplate(
            template="""Create a detailed analysis of this web content including:
1. Main topics covered
2. Key points and insights
3. Important facts or statistics
4. Conclusion or takeaways

Content:
{text}

Analysis:""",
            input_variables=["text"]
        )
        
        # Text splitter for long content
        self.text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=4000,
            chunk_overlap=200,
            length_function=len,
        )
    
    def scrape_webpage(self, url):
        """Scrape text content from a webpage"""
        try:
            headers = {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            }
            
            response = requests.get(url, headers=headers, timeout=10)
            response.raise_for_status()
            
            soup = BeautifulSoup(response.content, 'html.parser')
            
            # Remove script and style elements
            for script in soup(["script", "style", "nav", "footer", "header"]):
                script.decompose()
            
            # Extract text content
            text = soup.get_text()
            
            # Clean up text
            lines = (line.strip() for line in text.splitlines())
            chunks = (phrase.strip() for line in lines for phrase in line.split("  "))
            text = ' '.join(chunk for chunk in chunks if chunk)
            
            # Get page title
            title = soup.find('title')
            title = title.get_text().strip() if title else "Unknown Title"
            
            return {
                'title': title,
                'content': text,
                'url': url,
                'word_count': len(text.split())
            }
            
        except Exception as e:
            return {'error': f"Failed to scrape {url}: {str(e)}"}
    
    def summarize_content(self, content, summary_type="brief"):
        """Summarize content using different approaches"""
        
        if len(content.split()) < 100:
            return "Content too short to summarize meaningfully."
        
        try:
            # Split content if it's too long
            docs = self.text_splitter.create_documents([content])
            
            if summary_type == "brief":
                # Brief summary
                chain = load_summarize_chain(
                    self.llm, 
                    chain_type="stuff",
                    prompt=self.summary_prompt
                )
            else:
                # Detailed analysis
                chain = load_summarize_chain(
                    self.llm,
                    chain_type="stuff", 
                    prompt=self.detailed_prompt
                )
            
            if len(docs) == 1:
                result = chain.run(docs)
            else:
                # For very long content, use map-reduce
                chain = load_summarize_chain(
                    self.llm,
                    chain_type="map_reduce",
                    map_prompt=self.summary_prompt,
                    combine_prompt=self.summary_prompt
                )
                result = chain.run(docs)
            
            return result
            
        except Exception as e:
            return f"Summarization error: {str(e)}"
    
    def analyze_multiple_urls(self, urls):
        """Analyze multiple URLs and create comparative summary"""
        results = []
        
        print(f"Processing {len(urls)} URLs...")
        
        for i, url in enumerate(urls, 1):
            print(f"Processing {i}/{len(urls)}: {url}")
            
            # Scrape content
            scraped = self.scrape_webpage(url)
            
            if 'error' in scraped:
                results.append(scraped)
                continue
            
            # Summarize content
            summary = self.summarize_content(scraped['content'])
            
            results.append({
                'url': url,
                'title': scraped['title'],
                'word_count': scraped['word_count'],
                'summary': summary
            })
            
            # Be nice to servers
            time.sleep(1)
        
        return results
    
    def create_comparative_analysis(self, results):
        """Create a comparative analysis of multiple sources"""
        if not results or all('error' in r for r in results):
            return "No valid content to analyze."
        
        # Combine all summaries
        combined_content = ""
        for i, result in enumerate(results, 1):
            if 'error' not in result:
                combined_content += f"Source {i} ({result['title']}):\n{result['summary']}\n\n"
        
        # Create comparative analysis
        comparison_prompt = f"""Compare and analyze the following content from multiple sources:

{combined_content}

Provide a comprehensive analysis covering:
1. Common themes across sources
2. Unique insights from each source
3. Conflicting information (if any)
4. Overall conclusion

Analysis:"""
        
        try:
            comparison = self.llm(comparison_prompt)
            return comparison
        except Exception as e:
            return f"Comparison error: {str(e)}"

def main():
    summarizer = WebContentSummarizer()
    
    print("🌐 Web Content Summarizer")
    print("Commands:")
    print("1. 'url <website>' - Summarize single webpage")
    print("2. 'detailed <website>' - Detailed analysis of webpage")
    print("3. 'compare' - Compare multiple URLs")
    print("4. 'quit' - Exit\n")
    
    while True:
        command = input("Enter command: ").strip()
        
        if command.lower() in ['quit', 'exit', 'q']:
            break
        
        elif command.startswith('url '):
            url = command[4:].strip()
            print(f"Scraping and summarizing: {url}")
            
            # Scrape content
            scraped = summarizer.scrape_webpage(url)
            
            if 'error' in scraped:
                print(scraped['error'])
                continue
            
            print(f"\nTitle: {scraped['title']}")
            print(f"Word count: {scraped['word_count']}")
            print("\n" + "="*50)
            print("SUMMARY:")
            print("="*50)
            
            # Summarize
            summary = summarizer.summarize_content(scraped['content'])
            print(summary)
        
        elif command.startswith('detailed '):
            url = command[9:].strip()
            print(f"Creating detailed analysis of: {url}")
            
            # Scrape content
            scraped = summarizer.scrape_webpage(url)
            
            if 'error' in scraped:
                print(scraped['error'])
                continue
            
            print(f"\nTitle: {scraped['title']}")
            print(f"Word count: {scraped['word_count']}")
            print("\n" + "="*50)
            print("DETAILED ANALYSIS:")
            print("="*50)
            
            # Detailed analysis
            analysis = summarizer.summarize_content(scraped['content'], "detailed")
            print(analysis)
        
        elif command == 'compare':
            print("Enter URLs to compare (one per line, 'done' to finish):")
            urls = []
            while True:
                url = input("URL: ").strip()
                if url.lower() == 'done':
                    break
                if url:
                    urls.append(url)
            
            if len(urls) < 2:
                print("Need at least 2 URLs to compare.")
                continue
            
            print(f"\nAnalyzing {len(urls)} URLs...")
            results = summarizer.analyze_multiple_urls(urls)
            
            # Show individual summaries
            print("\n" + "="*60)
            print("INDIVIDUAL SUMMARIES:")
            print("="*60)
            
            for i, result in enumerate(results, 1):
                if 'error' in result:
                    print(f"Source {i}: {result['error']}")
                else:
                    print(f"\nSource {i}: {result['title']}")
                    print(f"URL: {result['url']}")
                    print(f"Words: {result['word_count']}")
                    print(f"Summary: {result['summary']}")
            
            # Create comparative analysis
            print("\n" + "="*60)
            print("COMPARATIVE ANALYSIS:")
            print("="*60)
            
            comparison = summarizer.create_comparative_analysis(results)
            print(comparison)
        
        else:
            print("Unknown command. Try again.")

if __name__ == "__main__":
    main()
