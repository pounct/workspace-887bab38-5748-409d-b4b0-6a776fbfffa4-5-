/**
 * Phoenix v4 - Text Tool
 * 
 * Simple text manipulation tools for Phoenix.
 */

import type { Tool, ToolInput, ToolOutput, ToolParameter } from '../tool';

// ============================================
// TEXT ANALYZE TOOL
// ============================================

const analyzeParameters: ToolParameter[] = [
  {
    name: 'text',
    type: 'string',
    required: true,
    description: 'Text to analyze',
  },
  {
    name: 'analysis',
    type: 'string',
    required: false,
    description: 'Type of analysis: words, sentences, keywords, sentiment',
    default: 'words',
    enum: ['words', 'sentences', 'keywords', 'sentiment'],
  },
];

export const textAnalyzeTool: Tool = {
  name: 'text_analyze',
  description: 'Analyze text for words, sentences, keywords, or sentiment',
  parameters: analyzeParameters,

  async execute(input: ToolInput): Promise<ToolOutput> {
    const { text, analysis = 'words' } = input as {
      text: string;
      analysis?: 'words' | 'sentences' | 'keywords' | 'sentiment';
    };

    try {
      let result: Record<string, unknown>;

      switch (analysis) {
        case 'words':
          const words = text.split(/\s+/).filter(w => w.length > 0);
          result = {
            wordCount: words.length,
            uniqueWords: new Set(words.map(w => w.toLowerCase())).size,
            averageWordLength: words.reduce((sum, w) => sum + w.length, 0) / words.length || 0,
          };
          break;

        case 'sentences':
          const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
          result = {
            sentenceCount: sentences.length,
            averageSentenceLength: sentences.reduce((sum, s) => sum + s.split(/\s+/).length, 0) / sentences.length || 0,
          };
          break;

        case 'keywords':
          // Simple keyword extraction (word frequency)
          const wordFreq: Record<string, number> = {};
          const stopWords = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'must', 'shall', 'can', 'need', 'dare', 'ought', 'used', 'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'as', 'into', 'through', 'during', 'before', 'after', 'above', 'below', 'between', 'under', 'again', 'further', 'then', 'once', 'and', 'but', 'or', 'nor', 'so', 'yet', 'both', 'either', 'neither', 'not', 'only', 'own', 'same', 'than', 'too', 'very', 'just', 'also']);
          
          text.toLowerCase().split(/\s+/).forEach(word => {
            const cleaned = word.replace(/[^a-z]/g, '');
            if (cleaned.length > 2 && !stopWords.has(cleaned)) {
              wordFreq[cleaned] = (wordFreq[cleaned] || 0) + 1;
            }
          });
          
          const keywords = Object.entries(wordFreq)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 10)
            .map(([word, count]) => ({ word, count }));
          
          result = { keywords };
          break;

        case 'sentiment':
          // Simple sentiment analysis
          const positive = ['good', 'great', 'excellent', 'wonderful', 'amazing', 'best', 'love', 'happy', 'joy', 'beautiful', 'fantastic', 'brilliant', 'awesome'];
          const negative = ['bad', 'terrible', 'awful', 'worst', 'hate', 'sad', 'angry', 'horrible', 'poor', 'disappointing', 'frustrating', 'annoying'];
          
          const lowerText = text.toLowerCase();
          let positiveCount = 0;
          let negativeCount = 0;
          
          positive.forEach(word => {
            const matches = lowerText.split(word).length - 1;
            positiveCount += matches;
          });
          
          negative.forEach(word => {
            const matches = lowerText.split(word).length - 1;
            negativeCount += matches;
          });
          
          const total = positiveCount + negativeCount;
          const sentiment = total === 0 ? 'neutral' : 
            positiveCount > negativeCount ? 'positive' : 
            negativeCount > positiveCount ? 'negative' : 'neutral';
          
          result = {
            sentiment,
            positiveScore: positiveCount,
            negativeScore: negativeCount,
            confidence: total === 0 ? 0 : Math.abs(positiveCount - negativeCount) / total,
          };
          break;

        default:
          result = { error: 'Unknown analysis type' };
      }

      return {
        success: true,
        result,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Text analysis failed',
      };
    }
  },
};

// ============================================
// TEXT TRANSFORM TOOL
// ============================================

const transformParameters: ToolParameter[] = [
  {
    name: 'text',
    type: 'string',
    required: true,
    description: 'Text to transform',
  },
  {
    name: 'transform',
    type: 'string',
    required: true,
    description: 'Transformation: uppercase, lowercase, titlecase, reverse, truncate, summarize',
    enum: ['uppercase', 'lowercase', 'titlecase', 'reverse', 'truncate', 'summarize'],
  },
  {
    name: 'maxLength',
    type: 'number',
    required: false,
    description: 'Maximum length for truncate',
    default: 100,
  },
];

export const textTransformTool: Tool = {
  name: 'text_transform',
  description: 'Transform text in various ways',
  parameters: transformParameters,

  async execute(input: ToolInput): Promise<ToolOutput> {
    const { text, transform, maxLength = 100 } = input as {
      text: string;
      transform: 'uppercase' | 'lowercase' | 'titlecase' | 'reverse' | 'truncate' | 'summarize';
      maxLength?: number;
    };

    try {
      let result: string;

      switch (transform) {
        case 'uppercase':
          result = text.toUpperCase();
          break;

        case 'lowercase':
          result = text.toLowerCase();
          break;

        case 'titlecase':
          result = text.replace(/\w\S*/g, txt => 
            txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase()
          );
          break;

        case 'reverse':
          result = text.split('').reverse().join('');
          break;

        case 'truncate':
          if (text.length <= maxLength) {
            result = text;
          } else {
            result = text.slice(0, maxLength).trim() + '...';
          }
          break;

        case 'summarize':
          // Simple summarization: first sentence or first 200 chars
          const firstSentence = text.split(/[.!?]/)[0];
          if (firstSentence.length <= 200) {
            result = firstSentence + '.';
          } else {
            result = firstSentence.slice(0, 200).trim() + '...';
          }
          break;

        default:
          result = text;
      }

      return {
        success: true,
        result: {
          original: text.slice(0, 100) + (text.length > 100 ? '...' : ''),
          transformed: result,
          transform,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Text transformation failed',
      };
    }
  },
};

// ============================================
// TEXT EXTRACT TOOL
// ============================================

const extractParameters: ToolParameter[] = [
  {
    name: 'text',
    type: 'string',
    required: true,
    description: 'Text to extract from',
  },
  {
    name: 'pattern',
    type: 'string',
    required: true,
    description: 'Pattern to extract: emails, urls, numbers, dates, hashtags, mentions',
    enum: ['emails', 'urls', 'numbers', 'dates', 'hashtags', 'mentions'],
  },
];

export const textExtractTool: Tool = {
  name: 'text_extract',
  description: 'Extract specific patterns from text',
  parameters: extractParameters,

  async execute(input: ToolInput): Promise<ToolOutput> {
    const { text, pattern } = input as {
      text: string;
      pattern: 'emails' | 'urls' | 'numbers' | 'dates' | 'hashtags' | 'mentions';
    };

    try {
      const patterns: Record<string, RegExp> = {
        emails: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
        urls: /https?:\/\/[^\s<]+[^<.,:;"')\]\s]/g,
        numbers: /\b\d+(?:\.\d+)?\b/g,
        dates: /\b\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}\b|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4}\b/gi,
        hashtags: /#\w+/g,
        mentions: /@\w+/g,
      };

      const regex = patterns[pattern];
      const matches = text.match(regex) || [];

      return {
        success: true,
        result: {
          pattern,
          matches,
          count: matches.length,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Text extraction failed',
      };
    }
  },
};
