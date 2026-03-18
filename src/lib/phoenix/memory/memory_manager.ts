/**
 * Phoenix v4 - Memory Manager
 * 
 * CRITICAL for real agent intelligence.
 * 
 * Memory Types:
 * - Working Memory: Active reasoning context (very limited, high relevance)
 * - Short-term Memory: Recent conversation/observations (session-based)
 * - Long-term Memory: Persistent facts and knowledge (semantic search)
 * - Episodic Memory: Task history and experiences (for learning)
 * 
 * Key Features:
 * - Memory decay (forget unimportant things)
 * - Relevance scoring (retrieve what matters)
 * - Context window management (don't overflow LLM)
 */

import type { 
  MemoryEntry, 
  MemoryType,
  WorkingMemory,
} from '../types';

// ============================================
// MEMORY MANAGER CONFIG
// ============================================

export interface MemoryManagerConfig {
  workingMemoryCapacity: number;
  shortTermMaxEntries: number;
  longTermMaxEntries: number;
  decayEnabled: boolean;
  decayRate: number; // How fast memory importance decays
  relevanceThreshold: number; // Minimum relevance to include
}

const DEFAULT_CONFIG: MemoryManagerConfig = {
  workingMemoryCapacity: 7, // Miller's law: 7±2 items
  shortTermMaxEntries: 100,
  longTermMaxEntries: 10000,
  decayEnabled: true,
  decayRate: 0.1,
  relevanceThreshold: 0.3,
};

// ============================================
// MEMORY MANAGER CLASS
// ============================================

export class MemoryManager {
  private config: MemoryManagerConfig;
  
  // Memory stores
  private workingMemory: WorkingMemory;
  private shortTermMemory: Map<string, MemoryEntry> = new Map();
  private longTermMemory: Map<string, MemoryEntry> = new Map();
  private episodicMemory: Map<string, MemoryEntry> = new Map();
  
  // Index for fast retrieval
  private tagIndex: Map<string, Set<string>> = new Map();
  private taskIndex: Map<string, Set<string>> = new Map();
  
  private listeners: Set<(event: MemoryEvent) => void> = new Set();

  constructor(config?: Partial<MemoryManagerConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    
    this.workingMemory = {
      id: `wm-${Date.now()}`,
      entries: [],
      capacity: this.config.workingMemoryCapacity,
      currentSize: 0,
      focusItems: [],
      attentionWeight: new Map(),
    };
  }

  // ============================================
  // WORKING MEMORY (Active Reasoning)
  // ============================================

  /**
   * Working memory holds what the agent is actively thinking about.
   * Very limited capacity (7±2 items by default).
   * High relevance items only.
   */
  
  addToWorkingMemory(entry: Omit<MemoryEntry, 'id' | 'createdAt' | 'accessCount' | 'lastAccessed' | 'decayFactor'>): MemoryEntry {
    const fullEntry: MemoryEntry = {
      ...entry,
      id: this.generateId('wm'),
      type: 'working',
      accessCount: 0,
      lastAccessed: new Date(),
      decayFactor: 1.0,
      createdAt: new Date(),
    };

    // If at capacity, evict lowest importance item
    if (this.workingMemory.entries.length >= this.config.workingMemoryCapacity) {
      this.evictFromWorkingMemory();
    }

    this.workingMemory.entries.push(fullEntry);
    this.workingMemory.currentSize = this.workingMemory.entries.length;
    
    this.updateIndices(fullEntry);
    this.emitEvent({ type: 'working_memory_add', entry: fullEntry });
    
    return fullEntry;
  }

  getWorkingMemory(): MemoryEntry[] {
    return [...this.workingMemory.entries].sort((a, b) => 
      (b.importance * (b.relevance || 1)) - (a.importance * (a.relevance || 1))
    );
  }

  setFocus(memoryIds: string[]): void {
    this.workingMemory.focusItems = memoryIds;
    
    // Update attention weights
    this.workingMemory.attentionWeight.clear();
    memoryIds.forEach((id, index) => {
      this.workingMemory.attentionWeight.set(id, 1.0 - (index * 0.1));
    });
    
    this.emitEvent({ type: 'focus_changed', focusItems: memoryIds });
  }

  private evictFromWorkingMemory(): void {
    // Find lowest importance * relevance item not in focus
    const entries = this.workingMemory.entries.filter(
      e => !this.workingMemory.focusItems.includes(e.id)
    );
    
    if (entries.length === 0) {
      // All items are in focus, remove lowest priority focused item
      entries.push(...this.workingMemory.entries);
    }
    
    entries.sort((a, b) => 
      (a.importance * (a.relevance || 1)) - (b.importance * (b.relevance || 1))
    );
    
    const toEvict = entries[0];
    const index = this.workingMemory.entries.findIndex(e => e.id === toEvict.id);
    
    if (index !== -1) {
      const evicted = this.workingMemory.entries.splice(index, 1)[0];
      
      // Move to short-term memory
      this.storeInShortTerm(evicted);
      
      this.emitEvent({ type: 'working_memory_evict', entry: evicted });
    }
    
    this.workingMemory.currentSize = this.workingMemory.entries.length;
  }

  // ============================================
  // SHORT-TERM MEMORY (Session Context)
  // ============================================

  /**
   * Short-term memory holds recent conversation and observations.
   * Session-based, cleared on reset.
   * Moderate decay.
   */

  storeInShortTerm(entry: MemoryEntry | Omit<MemoryEntry, 'id' | 'createdAt' | 'accessCount' | 'lastAccessed' | 'decayFactor'>): MemoryEntry {
    const fullEntry: MemoryEntry = 'id' in entry && entry.id ? entry as MemoryEntry : {
      ...entry,
      id: this.generateId('st'),
      type: 'short_term',
      accessCount: 0,
      lastAccessed: new Date(),
      decayFactor: 1.0,
      createdAt: new Date(),
    };

    this.shortTermMemory.set(fullEntry.id, fullEntry);
    
    // Enforce max size
    if (this.shortTermMemory.size > this.config.shortTermMaxEntries) {
      this.evictFromShortTerm();
    }
    
    this.updateIndices(fullEntry);
    this.emitEvent({ type: 'short_term_store', entry: fullEntry });
    
    return fullEntry;
  }

  getShortTermMemory(limit?: number): MemoryEntry[] {
    const entries = Array.from(this.shortTermMemory.values())
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    
    return limit ? entries.slice(0, limit) : entries;
  }

  private evictFromShortTerm(): void {
    // Find oldest, lowest importance entries
    const entries = Array.from(this.shortTermMemory.values())
      .sort((a, b) => {
        const scoreA = a.importance * a.decayFactor;
        const scoreB = b.importance * b.decayFactor;
        return scoreA - scoreB;
      });
    
    // Remove bottom 10%
    const toRemove = Math.ceil(entries.length * 0.1);
    for (let i = 0; i < toRemove; i++) {
      this.shortTermMemory.delete(entries[i].id);
      this.removeFromIndices(entries[i]);
    }
  }

  // ============================================
  // LONG-TERM MEMORY (Persistent Knowledge)
  // ============================================

  /**
   * Long-term memory stores facts and knowledge.
   * Persists across sessions.
   * Requires semantic search for retrieval.
   */

  storeInLongTerm(entry: Omit<MemoryEntry, 'id' | 'createdAt' | 'accessCount' | 'lastAccessed' | 'decayFactor'>): MemoryEntry {
    const fullEntry: MemoryEntry = {
      ...entry,
      id: this.generateId('lt'),
      type: 'long_term',
      importance: Math.max(entry.importance, 0.7), // Long-term must be important
      accessCount: 0,
      lastAccessed: new Date(),
      decayFactor: 1.0,
      createdAt: new Date(),
    };

    this.longTermMemory.set(fullEntry.id, fullEntry);
    
    // Enforce max size
    if (this.longTermMemory.size > this.config.longTermMaxEntries) {
      this.consolidateLongTerm();
    }
    
    this.updateIndices(fullEntry);
    this.emitEvent({ type: 'long_term_store', entry: fullEntry });
    
    return fullEntry;
  }

  async retrieveFromLongTerm(query: string, limit: number = 10): Promise<MemoryEntry[]> {
    // Simple keyword-based retrieval for now
    // In production, this would use embedding similarity
    const queryTerms = query.toLowerCase().split(/\s+/);
    
    const scored = Array.from(this.longTermMemory.values())
      .map(entry => {
        const content = entry.content.toLowerCase();
        const tagMatch = entry.tags.some(tag => 
          queryTerms.some(term => tag.toLowerCase().includes(term))
        );
        const contentMatch = queryTerms.some(term => content.includes(term));
        
        let score = 0;
        if (tagMatch) score += 0.5;
        if (contentMatch) score += 0.3;
        score += entry.importance * 0.2;
        
        entry.relevance = score;
        return { entry, score };
      })
      .filter(({ score }) => score >= this.config.relevanceThreshold)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
    
    // Update access for retrieved entries
    scored.forEach(({ entry }) => {
      entry.accessCount++;
      entry.lastAccessed = new Date();
    });
    
    return scored.map(({ entry }) => entry);
  }

  private consolidateLongTerm(): void {
    // Summarize and compress old, low-access entries
    const entries = Array.from(this.longTermMemory.values())
      .filter(e => e.accessCount < 2) // Rarely accessed
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    
    // Remove oldest 5% of rarely accessed entries
    const toRemove = Math.ceil(entries.length * 0.05);
    for (let i = 0; i < toRemove; i++) {
      this.longTermMemory.delete(entries[i].id);
      this.removeFromIndices(entries[i]);
    }
    
    this.emitEvent({ type: 'long_term_consolidate', removedCount: toRemove });
  }

  // ============================================
  // EPISODIC MEMORY (Task History)
  // ============================================

  /**
   * Episodic memory stores task executions and their outcomes.
   * Used for learning and improvement.
   * Organized by task, not time.
   */

  storeEpisode(entry: Omit<MemoryEntry, 'id' | 'type' | 'createdAt' | 'accessCount' | 'lastAccessed' | 'decayFactor'>): MemoryEntry {
    const fullEntry: MemoryEntry = {
      ...entry,
      id: this.generateId('ep'),
      type: 'episodic',
      accessCount: 0,
      lastAccessed: new Date(),
      decayFactor: 1.0,
      createdAt: new Date(),
    };

    this.episodicMemory.set(fullEntry.id, fullEntry);
    this.updateIndices(fullEntry);
    this.emitEvent({ type: 'episode_store', entry: fullEntry });
    
    return fullEntry;
  }

  getEpisodesByTask(taskId: string): MemoryEntry[] {
    const entryIds = this.taskIndex.get(taskId) || new Set();
    return Array.from(entryIds)
      .map(id => this.episodicMemory.get(id))
      .filter((e): e is MemoryEntry => e !== undefined)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  getRecentEpisodes(limit: number = 20): MemoryEntry[] {
    return Array.from(this.episodicMemory.values())
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, limit);
  }

  // ============================================
  // RETRIEVAL & CONTEXT BUILDING
  // ============================================

  /**
   * Build context for LLM from all memory types.
   * This is the key method for context window management.
   */

  buildContext(options: BuildContextOptions = {}): MemoryContext {
    const {
      query,
      maxTokens = 2000,
      includeWorking = true,
      includeShortTerm = true,
      includeLongTerm = true,
      includeEpisodic = false,
    } = options;

    const context: MemoryContext = {
      entries: [],
      estimatedTokens: 0,
      sources: {
        working: 0,
        shortTerm: 0,
        longTerm: 0,
        episodic: 0,
      },
    };

    // Working memory (always included if available)
    if (includeWorking) {
      const working = this.getWorkingMemory();
      for (const entry of working) {
        const tokens = this.estimateTokens(entry.content);
        if (context.estimatedTokens + tokens > maxTokens) break;
        
        context.entries.push(entry);
        context.estimatedTokens += tokens;
        context.sources.working++;
      }
    }

    // Short-term memory
    if (includeShortTerm && context.estimatedTokens < maxTokens) {
      const shortTerm = this.getShortTermMemory(20);
      for (const entry of shortTerm) {
        const tokens = this.estimateTokens(entry.content);
        if (context.estimatedTokens + tokens > maxTokens) break;
        
        context.entries.push(entry);
        context.estimatedTokens += tokens;
        context.sources.shortTerm++;
      }
    }

    // Long-term memory (query-based)
    if (includeLongTerm && query && context.estimatedTokens < maxTokens) {
      this.retrieveFromLongTerm(query, 10).then(longTerm => {
        for (const entry of longTerm) {
          const tokens = this.estimateTokens(entry.content);
          if (context.estimatedTokens + tokens > maxTokens) break;
          
          context.entries.push(entry);
          context.estimatedTokens += tokens;
          context.sources.longTerm++;
        }
      });
    }

    // Episodic memory (if relevant)
    if (includeEpisodic && context.estimatedTokens < maxTokens) {
      const episodes = this.getRecentEpisodes(5);
      for (const entry of episodes) {
        const tokens = this.estimateTokens(entry.content);
        if (context.estimatedTokens + tokens > maxTokens) break;
        
        context.entries.push(entry);
        context.estimatedTokens += tokens;
        context.sources.episodic++;
      }
    }

    return context;
  }

  // ============================================
  // MEMORY OPERATIONS
  // ============================================

  forget(entryId: string): boolean {
    // Remove from all memory stores
    const entry = 
      this.workingMemory.entries.find(e => e.id === entryId) ||
      this.shortTermMemory.get(entryId) ||
      this.longTermMemory.get(entryId) ||
      this.episodicMemory.get(entryId);
    
    if (!entry) return false;

    // Remove from working memory
    const wmIndex = this.workingMemory.entries.findIndex(e => e.id === entryId);
    if (wmIndex !== -1) {
      this.workingMemory.entries.splice(wmIndex, 1);
      this.workingMemory.currentSize = this.workingMemory.entries.length;
    }

    // Remove from other stores
    this.shortTermMemory.delete(entryId);
    this.longTermMemory.delete(entryId);
    this.episodicMemory.delete(entryId);

    this.removeFromIndices(entry);
    this.emitEvent({ type: 'forget', entryId });
    
    return true;
  }

  decay(): void {
    if (!this.config.decayEnabled) return;

    const applyDecay = (entry: MemoryEntry) => {
      const timeSinceAccess = Date.now() - entry.lastAccessed.getTime();
      const decayAmount = this.config.decayRate * (timeSinceAccess / (1000 * 60 * 60)); // Per hour
      entry.decayFactor = Math.max(0.1, entry.decayFactor - decayAmount);
    };

    this.workingMemory.entries.forEach(applyDecay);
    this.shortTermMemory.forEach(applyDecay);
    this.longTermMemory.forEach(applyDecay);
    this.episodicMemory.forEach(applyDecay);

    this.emitEvent({ type: 'decay_applied' });
  }

  consolidate(): void {
    // Move high-importance short-term memories to long-term
    const toPromote = Array.from(this.shortTermMemory.values())
      .filter(e => e.importance > 0.8 && e.accessCount > 2);
    
    for (const entry of toPromote) {
      this.shortTermMemory.delete(entry.id);
      this.storeInLongTerm(entry);
    }

    // Apply decay
    this.decay();
    
    this.emitEvent({ type: 'consolidate', promotedCount: toPromote.length });
  }

  clear(): void {
    this.workingMemory.entries = [];
    this.workingMemory.currentSize = 0;
    this.workingMemory.focusItems = [];
    this.workingMemory.attentionWeight.clear();
    
    this.shortTermMemory.clear();
    // Don't clear long-term memory
    this.episodicMemory.clear();
    
    this.tagIndex.clear();
    this.taskIndex.clear();
    
    this.emitEvent({ type: 'clear' });
  }

  // ============================================
  // STATISTICS
  // ============================================

  getStats(): MemoryStats {
    return {
      workingMemory: {
        count: this.workingMemory.entries.length,
        capacity: this.workingMemory.capacity,
        utilization: this.workingMemory.entries.length / this.workingMemory.capacity,
      },
      shortTerm: {
        count: this.shortTermMemory.size,
        maxEntries: this.config.shortTermMaxEntries,
      },
      longTerm: {
        count: this.longTermMemory.size,
        maxEntries: this.config.longTermMaxEntries,
      },
      episodic: {
        count: this.episodicMemory.size,
      },
      indices: {
        tags: this.tagIndex.size,
        tasks: this.taskIndex.size,
      },
    };
  }

  // ============================================
  // PRIVATE HELPERS
  // ============================================

  private updateIndices(entry: MemoryEntry): void {
    // Update tag index
    for (const tag of entry.tags) {
      const ids = this.tagIndex.get(tag) || new Set();
      ids.add(entry.id);
      this.tagIndex.set(tag, ids);
    }

    // Update task index
    if (entry.taskId) {
      const ids = this.taskIndex.get(entry.taskId) || new Set();
      ids.add(entry.id);
      this.taskIndex.set(entry.taskId, ids);
    }
  }

  private removeFromIndices(entry: MemoryEntry): void {
    // Remove from tag index
    for (const tag of entry.tags) {
      const ids = this.tagIndex.get(tag);
      if (ids) {
        ids.delete(entry.id);
        if (ids.size === 0) {
          this.tagIndex.delete(tag);
        }
      }
    }

    // Remove from task index
    if (entry.taskId) {
      const ids = this.taskIndex.get(entry.taskId);
      if (ids) {
        ids.delete(entry.id);
        if (ids.size === 0) {
          this.taskIndex.delete(entry.taskId);
        }
      }
    }
  }

  private estimateTokens(content: string): number {
    // Rough estimation: ~4 chars per token
    return Math.ceil(content.length / 4);
  }

  private generateId(prefix: string): string {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  // ============================================
  // EVENTS
  // ============================================

  subscribe(listener: (event: MemoryEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emitEvent(event: MemoryEvent): void {
    this.listeners.forEach(listener => listener(event));
  }

  // ============================================
  // SERIALIZATION
  // ============================================

  toJSON(): string {
    return JSON.stringify({
      workingMemory: this.workingMemory,
      shortTermMemory: Array.from(this.shortTermMemory.entries()),
      longTermMemory: Array.from(this.longTermMemory.entries()),
      episodicMemory: Array.from(this.episodicMemory.entries()),
    });
  }

  fromJSON(json: string): void {
    try {
      const parsed = JSON.parse(json);
      
      this.workingMemory = parsed.workingMemory;
      this.workingMemory.attentionWeight = new Map();
      
      this.shortTermMemory = new Map(parsed.shortTermMemory);
      this.longTermMemory = new Map(parsed.longTermMemory);
      this.episodicMemory = new Map(parsed.episodicMemory);
      
      // Rebuild indices
      this.tagIndex.clear();
      this.taskIndex.clear();
      
      this.shortTermMemory.forEach(e => this.updateIndices(e));
      this.longTermMemory.forEach(e => this.updateIndices(e));
      this.episodicMemory.forEach(e => this.updateIndices(e));
      
    } catch (error) {
      console.error('Failed to parse memory state:', error);
    }
  }
}

// ============================================
// TYPES
// ============================================

export interface BuildContextOptions {
  query?: string;
  maxTokens?: number;
  includeWorking?: boolean;
  includeShortTerm?: boolean;
  includeLongTerm?: boolean;
  includeEpisodic?: boolean;
}

export interface MemoryContext {
  entries: MemoryEntry[];
  estimatedTokens: number;
  sources: {
    working: number;
    shortTerm: number;
    longTerm: number;
    episodic: number;
  };
}

export interface MemoryStats {
  workingMemory: {
    count: number;
    capacity: number;
    utilization: number;
  };
  shortTerm: {
    count: number;
    maxEntries: number;
  };
  longTerm: {
    count: number;
    maxEntries: number;
  };
  episodic: {
    count: number;
  };
  indices: {
    tags: number;
    tasks: number;
  };
}

export type MemoryEventType =
  | 'working_memory_add'
  | 'working_memory_evict'
  | 'short_term_store'
  | 'long_term_store'
  | 'long_term_consolidate'
  | 'episode_store'
  | 'focus_changed'
  | 'forget'
  | 'decay_applied'
  | 'consolidate'
  | 'clear';

export interface MemoryEvent {
  type: MemoryEventType;
  entry?: MemoryEntry;
  entryId?: string;
  focusItems?: string[];
  removedCount?: number;
  promotedCount?: number;
}

// Singleton
let memoryManagerInstance: MemoryManager | null = null;

export function getMemoryManager(config?: Partial<MemoryManagerConfig>): MemoryManager {
  if (!memoryManagerInstance) {
    memoryManagerInstance = new MemoryManager(config);
  }
  return memoryManagerInstance;
}

export function createMemoryManager(config?: Partial<MemoryManagerConfig>): MemoryManager {
  return new MemoryManager(config);
}
