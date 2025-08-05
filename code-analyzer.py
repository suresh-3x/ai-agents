from langchain_community.llms import Ollama
from langchain.prompts import PromptTemplate
from langchain.chains import LLMChain
import os
import glob

class CodeAnalyzer:
    def __init__(self, model_name="codellama"):
        """Initialize code analyzer with Ollama CodeLlama model"""
        self.llm = Ollama(
            model=model_name,
            temperature=0.1,  # Low temperature for consistent code analysis
        )
        
        # Templates for different analysis types
        self.review_template = PromptTemplate(
            input_variables=["code", "language"],
            template="""You are an expert code reviewer. Analyze the following {language} code and provide:

1. Code Quality Assessment (1-10)
2. Issues Found (bugs, security, performance)
3. Improvement Suggestions
4. Best Practices Recommendations

Code to analyze:
```{language}
{code}
```

Analysis:"""
        )
        
        self.explain_template = PromptTemplate(
            input_variables=["code", "language"],
            template="""Explain what this {language} code does in simple terms:

```{language}
{code}
```

Explanation:"""
        )
        
        self.optimize_template = PromptTemplate(
            input_variables=["code", "language"],
            template="""Optimize the following {language} code for better performance and readability:

Original Code:
```{language}
{code}
```

Optimized Code:"""
        )
        
        # Create chains
        self.review_chain = LLMChain(llm=self.llm, prompt=self.review_template)
        self.explain_chain = LLMChain(llm=self.llm, prompt=self.explain_template)
        self.optimize_chain = LLMChain(llm=self.llm, prompt=self.optimize_template)
    
    def analyze_file(self, file_path):
        """Analyze a code file"""
        if not os.path.exists(file_path):
            return f"File {file_path} not found."
        
        # Detect language from extension
        ext = file_path.split('.')[-1].lower()
        language_map = {
            'py': 'python',
            'js': 'javascript',
            'java': 'java',
            'cpp': 'cpp',
            'c': 'c',
            'go': 'go',
            'rs': 'rust',
            'php': 'php',
            'rb': 'ruby'
        }
        
        language = language_map.get(ext, 'code')
        
        # Read file content
        try:
            with open(file_path, 'r', encoding='utf-8') as f:
                code = f.read()
        except Exception as e:
            return f"Error reading file: {e}"
        
        return self.analyze_code(code, language)
    
    def analyze_code(self, code, language="python"):
        """Perform comprehensive code analysis"""
        print(f"Analyzing {language} code...\n")
        
        try:
            # Code review
            review = self.review_chain.run(code=code, language=language)
            print("📊 CODE REVIEW")
            print("=" * 50)
            print(review)
            print("\n")
            
            return review
            
        except Exception as e:
            return f"Analysis error: {e}"
    
    def explain_code(self, code, language="python"):
        """Explain what the code does"""
        try:
            explanation = self.explain_chain.run(code=code, language=language)
            print("📖 CODE EXPLANATION")
            print("=" * 50)
            print(explanation)
            return explanation
        except Exception as e:
            return f"Explanation error: {e}"
    
    def optimize_code(self, code, language="python"):
        """Suggest code optimizations"""
        try:
            optimization = self.optimize_chain.run(code=code, language=language)
            print("⚡ CODE OPTIMIZATION")
            print("=" * 50)
            print(optimization)
            return optimization
        except Exception as e:
            return f"Optimization error: {e}"
    
    def analyze_project(self, project_path, file_extensions=['*.py']):
        """Analyze all code files in a project directory"""
        results = {}
        
        for ext in file_extensions:
            pattern = os.path.join(project_path, '**', ext)
            files = glob.glob(pattern, recursive=True)
            
            for file_path in files[:5]:  # Limit to first 5 files
                print(f"\n{'='*60}")
                print(f"Analyzing: {file_path}")
                print('='*60)
                
                result = self.analyze_file(file_path)
                results[file_path] = result
        
        return results

def main():
    analyzer = CodeAnalyzer()
    
    print("🔍 Code Analyzer Tool")
    print("Commands:")
    print("1. 'file <path>' - Analyze a specific file")
    print("2. 'code' - Analyze code snippet")
    print("3. 'explain' - Explain code snippet")
    print("4. 'optimize' - Optimize code snippet")
    print("5. 'project <path>' - Analyze project directory")
    print("6. 'quit' - Exit\n")
    
    while True:
        command = input("Enter command: ").strip()
        
        if command.lower() in ['quit', 'exit', 'q']:
            break
        
        elif command.startswith('file '):
            file_path = command[5:].strip()
            result = analyzer.analyze_file(file_path)
            print(result)
        
        elif command == 'code':
            print("Enter your code (type 'END' on a new line to finish):")
            code_lines = []
            while True:
                line = input()
                if line.strip() == 'END':
                    break
                code_lines.append(line)
            
            code = '\n'.join(code_lines)
            language = input("Language (default: python): ").strip() or "python"
            analyzer.analyze_code(code, language)
        
        elif command == 'explain':
            print("Enter your code (type 'END' on a new line to finish):")
            code_lines = []
            while True:
                line = input()
                if line.strip() == 'END':
                    break
                code_lines.append(line)
            
            code = '\n'.join(code_lines)
            language = input("Language (default: python): ").strip() or "python"
            analyzer.explain_code(code, language)
        
        elif command == 'optimize':
            print("Enter your code (type 'END' on a new line to finish):")
            code_lines = []
            while True:
                line = input()
                if line.strip() == 'END':
                    break
                code_lines.append(line)
            
            code = '\n'.join(code_lines)
            language = input("Language (default: python): ").strip() or "python"
            analyzer.optimize_code(code, language)
        
        elif command.startswith('project '):
            project_path = command[8:].strip()
            extensions = input("File extensions (default: *.py): ").strip()
            if extensions:
                extensions = extensions.split(',')
            else:
                extensions = ['*.py']
            
            analyzer.analyze_project(project_path, extensions)
        
        else:
            print("Unknown command. Try again.")

if __name__ == "__main__":
    main()
