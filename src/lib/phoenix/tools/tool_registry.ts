/**
 * Phoenix v4 - Tool Registry
 * 
 * Simple tool registration and discovery.
 * No abstractions. Just register and retrieve.
 */

import type { Tool, ToolParameter } from './tool';

// ============================================
// TOOL REGISTRY
// ============================================

export class ToolRegistry {
  private tools: Map<string, Tool> = new Map();
  private categories: Map<string, Set<string>> = new Map();

  // ============================================
  // REGISTRATION
  // ============================================

  register(tool: Tool, category?: string): void {
    if (this.tools.has(tool.name)) {
      console.warn(`Tool '${tool.name}' already registered, overwriting`);
    }
    
    this.tools.set(tool.name, tool);
    
    if (category) {
      const cat = this.categories.get(category) || new Set();
      cat.add(tool.name);
      this.categories.set(category, cat);
    }
  }

  registerMultiple(tools: Tool[], category?: string): void {
    for (const tool of tools) {
      this.register(tool, category);
    }
  }

  unregister(name: string): boolean {
    const tool = this.tools.get(name);
    if (!tool) return false;
    
    this.tools.delete(name);
    
    // Remove from categories
    for (const [_, toolNames] of this.categories) {
      toolNames.delete(name);
    }
    
    return true;
  }

  // ============================================
  // RETRIEVAL
  // ============================================

  get(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  list(): Tool[] {
    return Array.from(this.tools.values());
  }

  listNames(): string[] {
    return Array.from(this.tools.keys());
  }

  listByCategory(category: string): Tool[] {
    const names = this.categories.get(category);
    if (!names) return [];
    
    return Array.from(names)
      .map(name => this.tools.get(name))
      .filter((t): t is Tool => t !== undefined);
  }

  // ============================================
  // DISCOVERY (for agent planning)
  // ============================================

  findByCapability(description: string): Tool[] {
    // Simple keyword matching
    // In production, this could use embeddings
    const keywords = description.toLowerCase().split(/\s+/);
    
    return this.list().filter(tool => {
      const toolText = `${tool.name} ${tool.description}`.toLowerCase();
      return keywords.some(kw => toolText.includes(kw));
    });
  }

  getToolDescriptions(): string {
    const descriptions = this.list().map(tool => {
      const params = tool.parameters?.map(p => 
        `    - ${p.name}: ${p.type}${p.required ? ' (required)' : ''}`
      ).join('\n') || '    No parameters';
      
      return `- ${tool.name}: ${tool.description}\n${params}`;
    });
    
    return `Available Tools:\n${descriptions.join('\n\n')}`;
  }

  // ============================================
  // VALIDATION
  // ============================================

  validateInput(toolName: string, input: Record<string, unknown>): { valid: boolean; errors: string[] } {
    const tool = this.tools.get(toolName);
    if (!tool) {
      return { valid: false, errors: [`Tool '${toolName}' not found`] };
    }

    const errors: string[] = [];

    if (tool.parameters) {
      for (const param of tool.parameters) {
        const value = input[param.name];

        // Check required
        if (param.required && value === undefined) {
          errors.push(`Missing required parameter: ${param.name}`);
          continue;
        }

        // Skip validation if not provided and not required
        if (value === undefined) continue;

        // Type check
        const actualType = Array.isArray(value) ? 'array' : typeof value;
        if (actualType !== param.type) {
          errors.push(
            `Parameter '${param.name}' must be ${param.type}, got ${actualType}`
          );
        }

        // Enum check
        if (param.enum && !param.enum.includes(value)) {
          errors.push(
            `Parameter '${param.name}' must be one of: ${param.enum.join(', ')}`
          );
        }
      }
    }

    return { valid: errors.length === 0, errors };
  }

  // ============================================
  // UTILITY
  // ============================================

  clear(): void {
    this.tools.clear();
    this.categories.clear();
  }

  size(): number {
    return this.tools.size;
  }
}

// Singleton
let registryInstance: ToolRegistry | null = null;

export function getToolRegistry(): ToolRegistry {
  if (!registryInstance) {
    registryInstance = new ToolRegistry();
  }
  return registryInstance;
}

export function createToolRegistry(): ToolRegistry {
  return new ToolRegistry();
}
