/**
 * Phoenix v4 - Context Manager
 * 
 * Manages the LLM context window - critical for:
 * - Token efficiency
 * - Cost control
 * - Preventing hallucinations from context overflow
 * 
 * Key Operations:
 * - Retrieve: Get relevant memories
 * - Rank: Score by relevance
 * - Compress: Summarize/condense
 * - Inject: Build final context for LLM
 */

import type { MemoryEntry } from '../types';
import { MemoryManager, getMemoryManager, type MemoryContext } from '../memory/memory_manager';

// ============================================
// CONTEXT MANAGER CONFIG
// ============================================

export interface ContextManagerConfig {
  maxTokens: number;
  reservedTokens: number; // Reserved for system prompt + response
  compressionThreshold: number; // Start compression when at this % of capacity
  relevanceThreshold: number; // Minimum relevance to include
  enableSummarization: boolean;
}

const DEFAULT_CONFIG: ContextManagerConfig = {
  maxTokens: 4096,
  reservedTokens: 1000,
  compressionThreshold: 0.8,
  relevanceThreshold: 0.3,
  enableSummarization: true,
};

// ============================================
// CONTEXT WINDOW STATE
// ============================================

export interface ContextWindowState {
  currentTokens: number;
  maxTokens: number;
  utilization: number;
  compressionRatio: number;
  lastCompression?: Date;
  compressionCount: number;
}

// ============================================
// CONTEXT ENTRY
// ============================================

export interface ContextEntry {
  id: string;
  role: 'system' | 'user' | 'assistant' | 'tool' | 'memory';
  content: string;
  tokens: number;
  priority: number; // Higher = more important to keep
  source: 'input' | 'memory' | 'tool' | 'reasoning';
  timestamp: Date;
  compressed?: boolean;
}

// ============================================
// CONTEXT MANAGER CLASS
// ============================================

export class ContextManager {
  private config: ContextManagerConfig;
  private memoryManager: MemoryManager;
  
  private entries: ContextEntry[] = [];
  private state: ContextWindowState;
  
  private listeners: Set<(event: ContextEvent) => void> = new Set();

  constructor(config?: Partial<ContextManagerConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.memoryManager = getMemoryManager();
    
    this.state = {
      currentTokens: 0,
      maxTokens: this.config.maxTokens,
      utilization: 0,
      compressionRatio: 1.0,
      compressionCount: 0,
    };
  }

  // ============================================
  // CONTEXT ADDITION
  // ============================================

  addSystemPrompt(prompt: string): void {
    this.addEntry({
      id: `sys-${Date.now()}`,
      role: 'system',
      content: prompt,
      tokens: this.estimateTokens(prompt),
      priority: 100, // Highest priority - never remove
      source: 'input',
      timestamp: new Date(),
    });
  }

  addUserInput(content: string): void {
    this.addEntry({
      id: `user-${Date.now()}`,
      role: 'user',
      content,
      tokens: this.estimateTokens(content),
      priority: 80, // High priority - keep unless necessary
      source: 'input',
      timestamp: new Date(),
    });
  }

  addAssistantResponse(content: string): void {
    this.addEntry({
      id: `asst-${Date.now()}`,
      role: 'assistant',
      content,
      tokens: this.estimateTokens(content),
      priority: 60,
      source: 'reasoning',
      timestamp: new Date(),
    });
  }

  addToolResult(toolName: string, result: string): void {
    this.addEntry({
      id: `tool-${Date.now()}`,
      role: 'tool',
      content: `[${toolName}] ${result}`,
      tokens: this.estimateTokens(result),
      priority: 50,
      source: 'tool',
      timestamp: new Date(),
    });
  }

  addMemoryContext(query: string): void {
    const memoryContext = this.memoryManager.buildContext({
      query,
      maxTokens: this.getAvailableTokens() / 2, // Use at most half for memory
    });

    for (const entry of memoryContext.entries) {
      this.addEntry({
        id: entry.id,
        role: 'memory',
        content: entry.content,
        tokens: this.estimateTokens(entry.content),
        priority: 40 + entry.importance * 20, // 40-60 based on importance
        source: 'memory',
        timestamp: entry.createdAt,
      });
    }
  }

  private addEntry(entry: ContextEntry): void {
    // Check if we need compression
    if (this.needsCompression()) {
      this.compress();
    }

    this.entries.push(entry);
    this.updateState();
    
    this.emitEvent({ type: 'entry_added', entry });
  }

  // ============================================
  // CONTEXT BUILDING
  // ============================================

  buildContext(query?: string): BuiltContext {
    const availableTokens = this.getAvailableTokens();
    
    // Add memory context if query provided
    if (query) {
      this.addMemoryContext(query);
    }

    // Sort by priority, then by recency
    const sorted = [...this.entries].sort((a, b) => {
      if (a.priority !== b.priority) return b.priority - a.priority;
      return b.timestamp.getTime() - a.timestamp.getTime();
    });

    // Select entries that fit within token budget
    const selected: ContextEntry[] = [];
    let totalTokens = 0;

    for (const entry of sorted) {
      if (totalTokens + entry.tokens <= availableTokens) {
        selected.push(entry);
        totalTokens += entry.tokens;
      } else if (entry.priority >= 80) {
        // Always include high priority entries
        selected.push(entry);
        totalTokens += entry.tokens;
      }
    }

    // Re-sort for output (system first, then chronological)
    const ordered = this.orderEntries(selected);

    return {
      entries: ordered,
      totalTokens,
      availableTokens,
      utilization: totalTokens / this.state.maxTokens,
    };
  }

  getPrompt(): string {
    const context = this.buildContext();
    
    const parts: string[] = [];
    
    for (const entry of context.entries) {
      switch (entry.role) {
        case 'system':
          parts.push(`[SYSTEM]\n${entry.content}\n`);
          break;
        case 'user':
          parts.push(`[USER]\n${entry.content}\n`);
          break;
        case 'assistant':
          parts.push(`[ASSISTANT]\n${entry.content}\n`);
          break;
        case 'tool':
          parts.push(`[TOOL]\n${entry.content}\n`);
          break;
        case 'memory':
          parts.push(`[CONTEXT]\n${entry.content}\n`);
          break;
      }
    }
    
    return parts.join('\n---\n');
  }

  // ============================================
  // COMPRESSION
  // ============================================

  needsCompression(): boolean {
    return this.state.utilization >= this.config.compressionThreshold;
  }

  compress(): CompressionResult {
    const beforeTokens = this.state.currentTokens;
    const beforeCount = this.entries.length;

    // Mark for compression
    const toCompress = this.entries
      .filter(e => e.priority < 80 && !e.compressed) // Don't compress high priority or already compressed
      .sort((a, b) => a.priority - b.priority); // Lowest priority first

    if (toCompress.length === 0) {
      return { compressed: 0, tokensSaved: 0, ratio: 1.0 };
    }

    // Summarize low-priority entries
    const summarized = this.summarizeEntries(toCompress);

    // Remove compressed entries and add summary
    this.entries = this.entries.filter(e => !toCompress.includes(e));
    if (summarized) {
      this.entries.push({
        id: `summary-${Date.now()}`,
        role: 'system',
        content: `[Previous context summary]\n${summarized}`,
        tokens: this.estimateTokens(summarized),
        priority: 30,
        source: 'reasoning',
        timestamp: new Date(),
        compressed: true,
      });
    }

    this.updateState();
    this.state.compressionCount++;
    this.state.lastCompression = new Date();
    this.state.compressionRatio = this.state.currentTokens / beforeTokens;

    const result: CompressionResult = {
      compressed: beforeCount - this.entries.length,
      tokensSaved: beforeTokens - this.state.currentTokens,
      ratio: this.state.compressionRatio,
    };

    this.emitEvent({ type: 'compressed', result });
    
    return result;
  }

  private summarizeEntries(entries: ContextEntry[]): string | null {
    if (!this.config.enableSummarization) {
      return null;
    }

    // Simple summarization - concatenate and truncate
    // In production, this would call an LLM
    const contents = entries.map(e => e.content).join('\n');
    
    if (contents.length < 500) {
      return contents; // Too short to summarize
    }

    // Extract key points (simple approach)
    const lines = contents.split('\n').filter(l => l.trim());
    const keyPoints = lines.slice(0, 5).map(l => `• ${l.trim()}`);
    
    return `Summary of ${entries.length} previous entries:\n${keyPoints.join('\n')}`;
  }

  // ============================================
  // RANKING & SELECTION
  // ============================================

  rankByRelevance(query: string): ContextEntry[] {
    const queryTerms = query.toLowerCase().split(/\s+/);
    
    return [...this.entries].sort((a, b) => {
      // Calculate relevance scores
      const scoreA = this.calculateRelevance(a, queryTerms);
      const scoreB = this.calculateRelevance(b, queryTerms);
      
      // Combine with priority
      return (b.priority + scoreB * 20) - (a.priority + scoreA * 20);
    });
  }

  private calculateRelevance(entry: ContextEntry, queryTerms: string[]): number {
    const content = entry.content.toLowerCase();
    
    let score = 0;
    for (const term of queryTerms) {
      if (content.includes(term)) {
        score += 1;
      }
    }
    
    return score / queryTerms.length;
  }

  // ============================================
  // WINDOW MANAGEMENT
  // ============================================

  getAvailableTokens(): number {
    return this.config.maxTokens - this.config.reservedTokens;
  }

  getState(): ContextWindowState {
    return { ...this.state };
  }

  trim(keepLast: number = 5): void {
    if (this.entries.length <= keepLast) return;

    // Keep system entries and last N entries
    const systemEntries = this.entries.filter(e => e.role === 'system');
    const otherEntries = this.entries.filter(e => e.role !== 'system');
    
    const toKeep = otherEntries.slice(-keepLast);
    this.entries = [...systemEntries, ...toKeep];
    
    this.updateState();
    this.emitEvent({ type: 'trimmed', removedCount: otherEntries.length - toKeep.length });
  }

  clear(): void {
    // Keep system prompts
    this.entries = this.entries.filter(e => e.role === 'system');
    this.updateState();
    this.emitEvent({ type: 'cleared' });
  }

  reset(): void {
    this.entries = [];
    this.updateState();
    this.state.compressionCount = 0;
    this.emitEvent({ type: 'reset' });
  }

  // ============================================
  // PRIVATE HELPERS
  // ============================================

  private updateState(): void {
    this.state.currentTokens = this.entries.reduce((sum, e) => sum + e.tokens, 0);
    this.state.utilization = this.state.currentTokens / this.state.maxTokens;
  }

  private orderEntries(entries: ContextEntry[]): ContextEntry[] {
    const order: Record<string, number> = {
      system: 0,
      memory: 1,
      user: 2,
      assistant: 3,
      tool: 4,
    };

    return [...entries].sort((a, b) => {
      const orderDiff = order[a.role] - order[b.role];
      if (orderDiff !== 0) return orderDiff;
      return a.timestamp.getTime() - b.timestamp.getTime();
    });
  }

  private estimateTokens(content: string): number {
    return Math.ceil(content.length / 4);
  }

  // ============================================
  // EVENTS
  // ============================================

  subscribe(listener: (event: ContextEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emitEvent(event: ContextEvent): void {
    this.listeners.forEach(listener => listener(event));
  }

  // ============================================
  // SERIALIZATION
  // ============================================

  toJSON(): string {
    return JSON.stringify({
      entries: this.entries,
      state: this.state,
    });
  }

  fromJSON(json: string): void {
    try {
      const parsed = JSON.parse(json);
      this.entries = parsed.entries.map((e: ContextEntry) => ({
        ...e,
        timestamp: new Date(e.timestamp),
      }));
      this.state = {
        ...parsed.state,
        lastCompression: parsed.state.lastCompression 
          ? new Date(parsed.state.lastCompression) 
          : undefined,
      };
    } catch (error) {
      console.error('Failed to parse context state:', error);
    }
  }
}

// ============================================
// TYPES
// ============================================

export interface BuiltContext {
  entries: ContextEntry[];
  totalTokens: number;
  availableTokens: number;
  utilization: number;
}

export interface CompressionResult {
  compressed: number;
  tokensSaved: number;
  ratio: number;
}

export type ContextEventType =
  | 'entry_added'
  | 'compressed'
  | 'trimmed'
  | 'cleared'
  | 'reset';

export interface ContextEvent {
  type: ContextEventType;
  entry?: ContextEntry;
  result?: CompressionResult;
  removedCount?: number;
}

// Singleton
let contextManagerInstance: ContextManager | null = null;

export function getContextManager(config?: Partial<ContextManagerConfig>): ContextManager {
  if (!contextManagerInstance) {
    contextManagerInstance = new ContextManager(config);
  }
  return contextManagerInstance;
}

export function createContextManager(config?: Partial<ContextManagerConfig>): ContextManager {
  return new ContextManager(config);
}
