export type Tool = 'solver' | 'planner' | 'summarizer' | 'searcher';

export interface UploadedFile {
  name: string;
  type: string;
  size: number;
  base64: string;
}

export interface GroundingSource {
    uri: string;
    title: string;
}

export interface Law {
    title: string;
    summary: string;
    fullText: string;
}

export interface SearchResult {
    laws: Law[];
    sources: GroundingSource[];
}

export interface HistoryEntry {
    tool: Tool;
    input: string;
    output: string | string[] | SearchResult;
}

export interface ChatMessage {
    role: 'user' | 'model';
    text: string;
}