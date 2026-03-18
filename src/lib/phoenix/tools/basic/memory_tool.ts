/**
 * Phoenix v4 - Memory Tool
 * 
 * Tool for interacting with Phoenix's memory system.
 */

import type { Tool, ToolInput, ToolOutput, ToolParameter } from '../tool';
import { getMemoryManager } from '../../memory/memory_manager';

// ============================================
// MEMORY STORE TOOL
// ============================================

const storeParameters: ToolParameter[] = [
  {
    name: 'content',
    type: 'string',
    required: true,
    description: 'Content to store in memory',
  },
  {
    name: 'type',
    type: 'string',
    required: false,
    description: 'Memory type: working, short_term, long_term, episodic',
    default: 'short_term',
    enum: ['working', 'short_term', 'long_term', 'episodic'],
  },
  {
    name: 'importance',
    type: 'number',
    required: false,
    description: 'Importance score (0-1)',
    default: 0.5,
  },
  {
    name: 'tags',
    type: 'array',
    required: false,
    description: 'Tags for categorization',
  },
];

export const memoryStoreTool: Tool = {
  name: 'memory_store',
  description: 'Store information in Phoenix memory',
  parameters: storeParameters,

  async execute(input: ToolInput): Promise<ToolOutput> {
    const memoryManager = getMemoryManager();
    const { content, type = 'short_term', importance = 0.5, tags = [] } = input as {
      content: string;
      type?: 'working' | 'short_term' | 'long_term' | 'episodic';
      importance?: number;
      tags?: string[];
    };

    try {
      let entry;

      switch (type) {
        case 'working':
          entry = memoryManager.addToWorkingMemory({
            type: 'working',
            content,
            importance,
            tags: tags as string[],
          });
          break;

        case 'long_term':
          entry = memoryManager.storeInLongTerm({
            type: 'long_term',
            content,
            importance,
            tags: tags as string[],
          });
          break;

        case 'episodic':
          entry = memoryManager.storeEpisode({
            type: 'episodic',
            content,
            importance,
            tags: tags as string[],
          });
          break;

        default:
          entry = memoryManager.storeInShortTerm({
            type: 'short_term',
            content,
            importance,
            tags: tags as string[],
          });
      }

      return {
        success: true,
        result: {
          stored: true,
          memoryId: entry.id,
          type,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to store in memory',
      };
    }
  },
};

// ============================================
// MEMORY RETRIEVE TOOL
// ============================================

const retrieveParameters: ToolParameter[] = [
  {
    name: 'query',
    type: 'string',
    required: true,
    description: 'Query to search in memory',
  },
  {
    name: 'limit',
    type: 'number',
    required: false,
    description: 'Maximum number of results',
    default: 5,
  },
  {
    name: 'type',
    type: 'string',
    required: false,
    description: 'Filter by memory type',
  },
];

export const memoryRetrieveTool: Tool = {
  name: 'memory_retrieve',
  description: 'Retrieve information from Phoenix memory',
  parameters: retrieveParameters,

  async execute(input: ToolInput): Promise<ToolOutput> {
    const memoryManager = getMemoryManager();
    const { query, limit = 5 } = input as {
      query: string;
      limit?: number;
    };

    try {
      // Build context from memory
      const context = memoryManager.buildContext({
        query,
        maxTokens: 500,
      });

      const results = context.entries.slice(0, limit).map(entry => ({
        id: entry.id,
        content: entry.content,
        type: entry.type,
        importance: entry.importance,
        tags: entry.tags,
      }));

      return {
        success: true,
        result: {
          results,
          totalFound: context.entries.length,
          returned: results.length,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to retrieve from memory',
      };
    }
  },
};

// ============================================
// MEMORY STATS TOOL
// ============================================

export const memoryStatsTool: Tool = {
  name: 'memory_stats',
  description: 'Get statistics about Phoenix memory',

  async execute(): Promise<ToolOutput> {
    const memoryManager = getMemoryManager();

    try {
      const stats = memoryManager.getStats();

      return {
        success: true,
        result: stats,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get memory stats',
      };
    }
  },
};
