'use client';

/**
 * Phoenix v4 - Dashboard
 * 
 * Visual interface for the autonomous cognitive agent runtime.
 */

import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { 
  Brain, 
  Target, 
  Database, 
  Cpu, 
  Zap, 
  Activity, 
  Clock,
  CheckCircle,
  XCircle,
  Loader2,
  Send,
  RefreshCw,
  Trash2,
  Layers,
  Network,
  MessageSquare,
  BarChart3
} from 'lucide-react';

// ============================================
// TYPES
// ============================================

interface AgentState {
  id: string;
  name: string;
  version: string;
  status: string;
  currentGoal?: string;
  currentTaskId?: string;
  perception: {
    observations: Array<{
      id: string;
      type: string;
      content: string;
      timestamp: string;
      relevance: number;
    }>;
    attention: string[];
  };
  reasoning: {
    currentThought?: string;
    reasoningChain: Array<{
      id: string;
      type: string;
      content: string;
      timestamp: string;
    }>;
    decision?: {
      id: string;
      type: string;
      action: string;
      parameters: Record<string, unknown>;
      confidence: number;
      reasoning: string;
    };
  };
  memoryRefs: {
    workingMemoryId?: string;
    shortTermIds: string[];
  };
  contextWindow: {
    maxTokens: number;
    currentTokens: number;
    compressionRatio: number;
  };
  activeSubAgents: string[];
  metrics: {
    tasksCompleted: number;
    tasksFailed: number;
    toolsCalled: number;
    llmCalls: number;
    totalTokens: number;
    averageLatency: number;
  };
  lastActivity: string;
  createdAt: string;
}

interface Task {
  id: string;
  goal: string;
  status: string;
  priority: string;
  steps: Array<{
    id: string;
    description: string;
    status: string;
  }>;
  subtasks: string[];
  result?: unknown;
  createdAt: string;
  updatedAt: string;
}

interface MemoryStats {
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
}

interface MemoryEntry {
  id: string;
  type: string;
  content: string;
  importance: number;
  tags: string[];
  createdAt: string;
}

// ============================================
// MAIN COMPONENT
// ============================================

export default function PhoenixDashboard() {
  const [state, setState] = useState<AgentState | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [memory, setMemory] = useState<{ working: MemoryEntry[]; stats: MemoryStats } | null>(null);
  const [metrics, setMetrics] = useState<AgentState['metrics'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [goalInput, setGoalInput] = useState('');
  const [logs, setLogs] = useState<Array<{ timestamp: Date; message: string; type: 'info' | 'success' | 'error' }>>([]);

  const addLog = (message: string, type: 'info' | 'success' | 'error' = 'info') => {
    setLogs(prev => [...prev.slice(-50), { timestamp: new Date(), message, type }]);
  };

  const fetchData = useCallback(async () => {
    try {
      const response = await fetch('/api/phoenix?action=all');
      const json = await response.json();
      
      if (json.success) {
        setState(json.data.state);
        setTasks(json.data.tasks);
        setMemory(json.data.memory);
        setMetrics(json.data.metrics);
      }
    } catch (error) {
      addLog('Failed to fetch Phoenix state', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 2000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const processGoal = async () => {
    if (!goalInput.trim()) return;
    
    setProcessing(true);
    addLog(`Processing goal: "${goalInput}"`, 'info');
    
    try {
      const response = await fetch('/api/phoenix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'process',
          payload: { goal: goalInput },
        }),
      });
      
      const json = await response.json();
      
      if (json.success) {
        addLog(`Goal processed successfully in ${json.data.duration}ms`, 'success');
      } else {
        addLog(`Error: ${json.error}`, 'error');
      }
      
      setGoalInput('');
      await fetchData();
    } catch (error) {
      addLog('Failed to process goal', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const resetAgent = async () => {
    try {
      await fetch('/api/phoenix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset' }),
      });
      addLog('Phoenix reset successfully', 'success');
      await fetchData();
    } catch (error) {
      addLog('Failed to reset Phoenix', 'error');
    }
  };

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      idle: 'bg-gray-500',
      thinking: 'bg-blue-500',
      planning: 'bg-purple-500',
      executing: 'bg-orange-500',
      waiting: 'bg-yellow-500',
      reflecting: 'bg-cyan-500',
      error: 'bg-red-500',
    };
    return colors[status] || 'bg-gray-500';
  };

  const getPriorityColor = (priority: string) => {
    const colors: Record<string, string> = {
      critical: 'destructive',
      high: 'warning',
      normal: 'default',
      low: 'secondary',
    };
    return colors[priority] || 'default';
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Brain className="h-16 w-16 animate-pulse text-primary" />
          <p className="text-muted-foreground">Initializing Phoenix v4...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="container flex h-16 items-center justify-between px-4">
          <div className="flex items-center gap-3">
            <Brain className="h-8 w-8 text-primary" />
            <div>
              <h1 className="text-xl font-bold">Phoenix v4</h1>
              <p className="text-xs text-muted-foreground">Autonomous Cognitive Agent Runtime</p>
            </div>
          </div>
          
          <div className="flex items-center gap-4">
            {state && (
              <div className="flex items-center gap-2">
                <div className={`h-2 w-2 rounded-full ${getStatusColor(state.status)} animate-pulse`} />
                <Badge variant="outline">{state.status}</Badge>
              </div>
            )}
            <Button variant="outline" size="icon" onClick={fetchData}>
              <RefreshCw className="h-4 w-4" />
            </Button>
            <Button variant="destructive" size="icon" onClick={resetAgent}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="container px-4 py-6">
        <Tabs defaultValue="console" className="space-y-6">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="console" className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4" />
              Console
            </TabsTrigger>
            <TabsTrigger value="state" className="flex items-center gap-2">
              <Brain className="h-4 w-4" />
              State
            </TabsTrigger>
            <TabsTrigger value="tasks" className="flex items-center gap-2">
              <Target className="h-4 w-4" />
              Tasks
            </TabsTrigger>
            <TabsTrigger value="memory" className="flex items-center gap-2">
              <Database className="h-4 w-4" />
              Memory
            </TabsTrigger>
            <TabsTrigger value="metrics" className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4" />
              Metrics
            </TabsTrigger>
          </TabsList>

          {/* Console Tab */}
          <TabsContent value="console">
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Input */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Send className="h-5 w-5" />
                    Agent Input
                  </CardTitle>
                  <CardDescription>
                    Enter a goal for Phoenix to process
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Textarea
                    placeholder="Enter your goal here..."
                    value={goalInput}
                    onChange={(e) => setGoalInput(e.target.value)}
                    className="min-h-[120px]"
                  />
                  <Button 
                    className="w-full" 
                    onClick={processGoal}
                    disabled={processing || !goalInput.trim()}
                  >
                    {processing ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Processing...
                      </>
                    ) : (
                      <>
                        <Zap className="mr-2 h-4 w-4" />
                        Process Goal
                      </>
                    )}
                  </Button>
                </CardContent>
              </Card>

              {/* Logs */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Activity className="h-5 w-5" />
                    Activity Log
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="h-[300px]">
                    <div className="space-y-2">
                      {logs.map((log, i) => (
                        <div 
                          key={i}
                          className={`text-sm p-2 rounded ${
                            log.type === 'success' ? 'bg-green-500/10 text-green-600' :
                            log.type === 'error' ? 'bg-red-500/10 text-red-600' :
                            'bg-muted'
                          }`}
                        >
                          <span className="text-muted-foreground text-xs">
                            {log.timestamp.toLocaleTimeString()}
                          </span>
                          <span className="ml-2">{log.message}</span>
                        </div>
                      ))}
                      {logs.length === 0 && (
                        <p className="text-muted-foreground text-sm">No activity yet</p>
                      )}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>
            </div>

            {/* Reasoning Chain */}
            {state?.reasoning && (
              <Card className="mt-6">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Network className="h-5 w-5" />
                    Reasoning Chain
                  </CardTitle>
                  <CardDescription>
                    OODA Loop: Observe → Orient → Decide → Act
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="h-[200px]">
                    <div className="space-y-3">
                      {state.reasoning.reasoningChain.map((step, i) => (
                        <div key={step.id} className="flex items-start gap-3">
                          <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-xs">
                            {i + 1}
                          </div>
                          <div>
                            <Badge variant="outline" className="mb-1">{step.type}</Badge>
                            <p className="text-sm">{step.content}</p>
                          </div>
                        </div>
                      ))}
                      {state.reasoning.reasoningChain.length === 0 && (
                        <p className="text-muted-foreground text-sm">No reasoning steps yet</p>
                      )}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* State Tab */}
          <TabsContent value="state">
            <div className="grid gap-6 md:grid-cols-2">
              {/* Current State */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Cpu className="h-5 w-5" />
                    Agent State
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground">ID</p>
                      <p className="font-mono">{state?.id}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Version</p>
                      <p className="font-mono">{state?.version}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Status</p>
                      <Badge>{state?.status}</Badge>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Active SubAgents</p>
                      <p className="font-mono">{state?.activeSubAgents.length || 0}</p>
                    </div>
                  </div>
                  
                  <Separator />
                  
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">Current Goal</p>
                    <p className="text-sm">{state?.currentGoal || 'No active goal'}</p>
                  </div>
                  
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">Current Thought</p>
                    <p className="text-sm">{state?.reasoning?.currentThought || 'No active thought'}</p>
                  </div>
                </CardContent>
              </Card>

              {/* Perception */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Eye className="h-5 w-5" />
                    Perception
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ScrollArea className="h-[250px]">
                    <div className="space-y-3">
                      {state?.perception?.observations?.map((obs) => (
                        <div key={obs.id} className="p-3 bg-muted rounded-lg">
                          <div className="flex items-center justify-between mb-1">
                            <Badge variant="outline">{obs.type}</Badge>
                            <span className="text-xs text-muted-foreground">
                              Relevance: {(obs.relevance * 100).toFixed(0)}%
                            </span>
                          </div>
                          <p className="text-sm">{obs.content}</p>
                        </div>
                      ))}
                      {state?.perception?.observations?.length === 0 && (
                        <p className="text-muted-foreground text-sm">No observations</p>
                      )}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>

              {/* Context Window */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Layers className="h-5 w-5" />
                    Context Window
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <div className="flex justify-between mb-2">
                      <span className="text-sm">Token Usage</span>
                      <span className="text-sm text-muted-foreground">
                        {state?.contextWindow?.currentTokens} / {state?.contextWindow?.maxTokens}
                      </span>
                    </div>
                    <Progress 
                      value={(state?.contextWindow?.currentTokens || 0) / (state?.contextWindow?.maxTokens || 1) * 100}
                    />
                  </div>
                  
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground">Compression Ratio</p>
                      <p className="text-2xl font-bold">
                        {state?.contextWindow?.compressionRatio?.toFixed(2) || '1.00'}
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">Working Memory</p>
                      <p className="text-2xl font-bold">
                        {memory?.stats?.workingMemory?.count || 0}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Decision */}
              {state?.reasoning?.decision && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Zap className="h-5 w-5" />
                      Current Decision
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Badge>{state.reasoning.decision.type}</Badge>
                      <span className="ml-2 text-sm">{state.reasoning.decision.action}</span>
                    </div>
                    
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Confidence</p>
                      <Progress value={state.reasoning.decision.confidence * 100} />
                    </div>
                    
                    <div>
                      <p className="text-sm text-muted-foreground mb-1">Reasoning</p>
                      <p className="text-sm">{state.reasoning.decision.reasoning}</p>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>

          {/* Tasks Tab */}
          <TabsContent value="tasks">
            <div className="grid gap-4">
              {tasks.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center">
                    <Target className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">No tasks yet. Submit a goal to create tasks.</p>
                  </CardContent>
                </Card>
              ) : (
                tasks.map((task) => (
                  <Card key={task.id}>
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          {task.status === 'completed' ? (
                            <CheckCircle className="h-5 w-5 text-green-500" />
                          ) : task.status === 'failed' ? (
                            <XCircle className="h-5 w-5 text-red-500" />
                          ) : task.status === 'running' ? (
                            <Loader2 className="h-5 w-5 animate-spin text-blue-500" />
                          ) : (
                            <Clock className="h-5 w-5 text-muted-foreground" />
                          )}
                          <CardTitle className="text-base">{task.goal}</CardTitle>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={getPriorityColor(task.priority) as "default" | "secondary" | "destructive"}>
                            {task.priority}
                          </Badge>
                          <Badge variant="outline">{task.status}</Badge>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {task.steps.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-sm text-muted-foreground">Steps:</p>
                          <div className="grid gap-2">
                            {task.steps.map((step, i) => (
                              <div key={step.id} className="flex items-center gap-2 text-sm">
                                <span className="w-5 h-5 rounded-full bg-muted flex items-center justify-center text-xs">
                                  {i + 1}
                                </span>
                                <span className="flex-1">{step.description}</span>
                                <Badge variant="outline" className="text-xs">{step.status}</Badge>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      
                      {task.subtasks.length > 0 && (
                        <div className="mt-2">
                          <p className="text-sm text-muted-foreground">Subtasks: {task.subtasks.length}</p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </TabsContent>

          {/* Memory Tab */}
          <TabsContent value="memory">
            <div className="grid gap-6 md:grid-cols-2">
              {/* Working Memory */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Brain className="h-5 w-5" />
                    Working Memory
                  </CardTitle>
                  <CardDescription>
                    Active reasoning context (7±2 items)
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="mb-4">
                    <Progress value={(memory?.stats?.workingMemory?.utilization || 0) * 100} />
                    <p className="text-xs text-muted-foreground mt-1">
                      {memory?.stats?.workingMemory?.count} / {memory?.stats?.workingMemory?.capacity} slots
                    </p>
                  </div>
                  
                  <ScrollArea className="h-[200px]">
                    <div className="space-y-2">
                      {memory?.working?.map((entry) => (
                        <div key={entry.id} className="p-3 bg-muted rounded-lg">
                          <div className="flex items-center justify-between mb-1">
                            <Badge variant="outline">{entry.type}</Badge>
                            <span className="text-xs">Importance: {(entry.importance * 100).toFixed(0)}%</span>
                          </div>
                          <p className="text-sm">{entry.content}</p>
                          {entry.tags.length > 0 && (
                            <div className="flex gap-1 mt-2">
                              {entry.tags.map((tag) => (
                                <Badge key={tag} variant="secondary" className="text-xs">{tag}</Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </ScrollArea>
                </CardContent>
              </Card>

              {/* Memory Stats */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Database className="h-5 w-5" />
                    Memory Statistics
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-4 bg-muted rounded-lg">
                      <p className="text-sm text-muted-foreground">Short-term</p>
                      <p className="text-2xl font-bold">{memory?.stats?.shortTerm?.count || 0}</p>
                    </div>
                    <div className="p-4 bg-muted rounded-lg">
                      <p className="text-sm text-muted-foreground">Long-term</p>
                      <p className="text-2xl font-bold">{memory?.stats?.longTerm?.count || 0}</p>
                    </div>
                    <div className="p-4 bg-muted rounded-lg">
                      <p className="text-sm text-muted-foreground">Episodic</p>
                      <p className="text-2xl font-bold">{memory?.stats?.episodic?.count || 0}</p>
                    </div>
                    <div className="p-4 bg-muted rounded-lg">
                      <p className="text-sm text-muted-foreground">Tags Index</p>
                      <p className="text-2xl font-bold">{memory?.stats?.indices?.tags || 0}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Metrics Tab */}
          <TabsContent value="metrics">
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {metrics && Object.entries(metrics).map(([key, value]) => (
                <Card key={key}>
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-sm text-muted-foreground capitalize">
                          {key.replace(/([A-Z])/g, ' $1').trim()}
                        </p>
                        <p className="text-3xl font-bold">
                          {typeof value === 'number' ? (Number.isInteger(value) ? value : value.toFixed(2)) : value}
                        </p>
                      </div>
                      {key === 'tasksCompleted' && <CheckCircle className="h-8 w-8 text-green-500" />}
                      {key === 'tasksFailed' && <XCircle className="h-8 w-8 text-red-500" />}
                      {key === 'toolsCalled' && <Zap className="h-8 w-8 text-orange-500" />}
                      {key === 'llmCalls' && <Brain className="h-8 w-8 text-purple-500" />}
                      {key === 'totalTokens' && <Database className="h-8 w-8 text-blue-500" />}
                      {key === 'averageLatency' && <Clock className="h-8 w-8 text-cyan-500" />}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
            
            {/* Architecture Overview */}
            <Card className="mt-6">
              <CardHeader>
                <CardTitle>Phoenix v4 Architecture</CardTitle>
                <CardDescription>
                  Autonomous Cognitive Agent Runtime
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="bg-muted p-4 rounded-lg font-mono text-sm overflow-x-auto">
                  <pre>{`
┌─────────────────────────────────────────────────────┐
│                  LLM Gateway (future)               │
└───────────────────────┬─────────────────────────────┘
                        │
┌───────────────────────▼─────────────────────────────┐
│              Phoenix Agent Core                      │
│  ┌─────────────────────────────────────────────┐    │
│  │           Reasoning Loop (OODA)              │    │
│  │   Perceive → Think → Plan → Act             │    │
│  │      ↓                    ↓                  │    │
│  │   Reflect ←───────────── Store               │    │
│  └─────────────────────────────────────────────┘    │
│                                                      │
│  ┌─────────┐ ┌─────────┐ ┌─────────────────────┐   │
│  │ Memory  │ │ Context │ │  Agent State        │   │
│  │ Manager │ │ Manager │ │  Manager            │   │
│  └─────────┘ └─────────┘ └─────────────────────┘   │
│                                                      │
│  ┌─────────────────────────────────────────────┐    │
│  │          Task Manager                        │    │
│  │      Create, Decompose, Track               │    │
│  └─────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────┘
`}</pre>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

// Missing import
function Eye(props: React.ComponentProps<typeof Brain>) {
  return <Activity {...props} />;
}
