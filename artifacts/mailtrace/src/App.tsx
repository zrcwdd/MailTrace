import { useState, useRef, useEffect } from 'react';
import { QueryClient, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Loader2, AlertCircle, ChevronDown, ChevronUp, Radar } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { motion, AnimatePresence } from 'framer-motion';

const queryClient = new QueryClient();

export interface TraceStep {
  type: 'reasoning' | 'check_result' | 'error';
  step?: number;
  reasoning?: string;
  hypotheses?: string[];
  nextCheck?: string | null;
  diagnosis?: string | null;
  recommendation?: string | null;
  plainLanguageSummary?: string | null;
  check?: string;
  result?: object;
  message?: string;
  raw?: string;
}

const STATUS_MESSAGES = [
  'Checking live DNS records...',
  'Analyzing authentication policies...',
  'Cross-referencing mail server configuration...',
  'Ruling out possible causes...',
  'Synthesizing findings...',
  'Evaluating sender reputation signals...',
];

function Main() {
  const [symptom, setSymptom] = useState('');
  const [domain, setDomain] = useState('');
  const [visibleSteps, setVisibleSteps] = useState<TraceStep[]>([]);
  const [traceOpen, setTraceOpen] = useState(false);
  const [statusIdx, setStatusIdx] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const statusIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const diagnoseMutation = useMutation({
    mutationFn: async (data: { symptom: string; domain: string }) => {
      const res = await fetch('/api/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to diagnose');
      return res.json() as Promise<{ trace: TraceStep[] }>;
    },
    onSuccess: (data) => {
      if (statusIntervalRef.current) {
        clearInterval(statusIntervalRef.current);
        statusIntervalRef.current = null;
      }
      setVisibleSteps([]);
      setTraceOpen(true);
      data.trace.forEach((step, i) => {
        setTimeout(() => {
          setVisibleSteps((prev) => [...prev, step]);
        }, i * 900);
      });
    },
    onError: () => {
      if (statusIntervalRef.current) {
        clearInterval(statusIntervalRef.current);
        statusIntervalRef.current = null;
      }
    },
  });

  const handleDiagnose = (e: React.FormEvent) => {
    e.preventDefault();
    if (!symptom || !domain) return;
    setVisibleSteps([]);
    setTraceOpen(false);
    setStatusIdx(0);
    if (statusIntervalRef.current) clearInterval(statusIntervalRef.current);
    statusIntervalRef.current = setInterval(() => {
      setStatusIdx((prev) => (prev + 1) % STATUS_MESSAGES.length);
    }, 1500);
    diagnoseMutation.mutate({ symptom, domain });
  };

  useEffect(() => {
    return () => {
      if (statusIntervalRef.current) clearInterval(statusIntervalRef.current);
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [visibleSteps]);

  const finalStep = visibleSteps.find((s) => s.diagnosis);
  const traceSteps = visibleSteps.filter((s) => !s.diagnosis);
  const hasResults = visibleSteps.length > 0;

  return (
    <div className="min-h-[100dvh] w-full bg-background text-foreground flex flex-col items-center py-12 px-4 sm:px-6 lg:px-8 font-sans">
      <div className="w-full max-w-4xl space-y-8">
        {/* Header */}
        <header className="space-y-3 border-b border-border/50 pb-6">
          <h1 className="text-4xl font-bold tracking-tight text-foreground flex items-center gap-3">
            <Radar className="h-8 w-8 text-primary" />
            MailTrace
          </h1>
          <div className="flex flex-col gap-1.5">
            <p className="text-lg text-muted-foreground font-medium">
              AI Email &amp; DNS Diagnostic Agent
            </p>
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Live DNS Resolver</span>
            </div>
          </div>
        </header>

        {/* Input Section */}
        <Card className="p-6 bg-card border-border shadow-md">
          <form onSubmit={handleDiagnose} className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="symptom" className="text-sm font-medium text-foreground">
                Describe the email problem
              </Label>
              <Textarea
                id="symptom"
                aria-describedby="symptom-note"
                placeholder="e.g. Our emails are going to spam"
                className="bg-white border-input focus-visible:ring-primary focus-visible:border-primary h-24 text-base shadow-sm"
                value={symptom}
                onChange={(e) => setSymptom(e.target.value)}
                disabled={diagnoseMutation.isPending}
              />
              <p id="symptom-note" className="text-sm text-muted-foreground">
                Don't paste private or real emails into this demo. Google may use what you type.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="domain" className="text-sm font-medium text-foreground">
                Domain to diagnose
              </Label>
              <Input
                id="domain"
                placeholder="e.g. example.com"
                className="bg-white border-input focus-visible:ring-primary focus-visible:border-primary font-mono text-base h-12 shadow-sm"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                disabled={diagnoseMutation.isPending}
              />
            </div>
            <Button
              type="submit"
              disabled={!symptom || !domain || diagnoseMutation.isPending}
              className="w-full h-12 text-base font-medium bg-[#21295C] hover:bg-[#21295C]/90 text-white transition-all duration-200 rounded-lg shadow-sm"
            >
              {diagnoseMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={statusIdx}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.25 }}
                    >
                      {STATUS_MESSAGES[statusIdx]}
                    </motion.span>
                  </AnimatePresence>
                </>
              ) : (
                'Diagnose'
              )}
            </Button>
          </form>
        </Card>

        {/* Error State */}
        {diagnoseMutation.isError && (
          <Alert variant="destructive" className="bg-destructive/10 border-destructive/20 text-destructive">
            <AlertCircle className="h-5 w-5" />
            <AlertTitle>Diagnosis Failed</AlertTitle>
            <AlertDescription>
              {diagnoseMutation.error instanceof Error
                ? diagnoseMutation.error.message
                : 'An unexpected error occurred.'}
            </AlertDescription>
          </Alert>
        )}

        {/* Results Section */}
        {hasResults && (
          <div className="space-y-8 pb-20">
            {/* Final Diagnosis Card */}
            <AnimatePresence>
              {finalStep && (
                <motion.div
                  initial={{ opacity: 0, y: 20, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.4 }}
                >
                  <Card className="p-8 border border-[#E5D073] bg-[#F9E795]/20 shadow-lg relative overflow-hidden rounded-2xl">
                    <div className="absolute top-0 left-0 w-2 h-full bg-[#F9E795]" />

                    {/* Plain-language summary */}
                    {finalStep.plainLanguageSummary && (
                      <div className="mb-6">
                        <p className="text-2xl font-medium text-foreground leading-snug">
                          {finalStep.plainLanguageSummary}
                        </p>
                      </div>
                    )}

                    {/* Technical details inside collapsible */}
                    <div className="border-t border-[#E5D073]/40 pt-5 mt-2">
                      <button
                        onClick={() => setTraceOpen((o) => !o)}
                        className="flex items-center gap-2 text-sm text-[#21295C] hover:text-primary transition-colors font-medium w-full text-left"
                      >
                        {traceOpen ? (
                          <ChevronUp className="h-4 w-4 flex-shrink-0" />
                        ) : (
                          <ChevronDown className="h-4 w-4 flex-shrink-0" />
                        )}
                        {traceOpen ? 'Hide technical details' : 'See how I figured this out'}
                      </button>

                      <AnimatePresence>
                        {traceOpen && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.3, ease: 'easeInOut' }}
                            className="overflow-hidden"
                          >
                            <div className="pt-8 space-y-8">
                              {/* Trace steps */}
                              {traceSteps.map((step, idx) => {
                                if (step.type === 'reasoning') {
                                  return (
                                    <motion.div
                                      key={`step-${idx}`}
                                      initial={{ opacity: 0, x: -16 }}
                                      animate={{ opacity: 1, x: 0 }}
                                      className="flex gap-4 items-start"
                                    >
                                      <div className="flex-shrink-0 w-10 h-10 rounded-full bg-[#EBEFF5] flex items-center justify-center text-lg border border-[#D3DCE6] shadow-sm">
                                        🤔
                                      </div>
                                      <div className="flex-1 p-5 rounded-xl bg-[#EBEFF5] border border-[#D3DCE6] border-l-4 border-l-primary/60 text-foreground shadow-sm">
                                        <p className="text-base leading-relaxed text-foreground/90">{step.reasoning}</p>
                                        {step.hypotheses && step.hypotheses.length > 0 && (
                                          <div className="mt-4 pt-4 border-t border-slate-200/60">
                                            <p className="text-xs font-semibold text-primary uppercase tracking-wider mb-2">
                                              Hypotheses
                                            </p>
                                            <div className="flex flex-wrap gap-2">
                                              {step.hypotheses.map((h, i) => {
                                                const lower = h.toLowerCase();
                                                let style = "bg-white text-slate-600 border-slate-200 shadow-sm";
                                                if (lower.includes('confirmed') || lower.includes('likely') || lower.includes('primary cause')) {
                                                  style = "bg-primary/10 text-primary border-primary/20 font-medium";
                                                } else if (lower.includes('ruled out') || lower.includes('unlikely') || lower.includes('not')) {
                                                  style = "bg-slate-100 text-slate-400 border-transparent line-through opacity-80";
                                                }
                                                return (
                                                  <span key={i} className={`text-xs px-2.5 py-1 rounded-full border ${style}`}>
                                                    {h}
                                                  </span>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        )}
                                      </div>
                                    </motion.div>
                                  );
                                }

                                if (step.type === 'check_result') {
                                  return (
                                    <motion.div
                                      key={`step-${idx}`}
                                      initial={{ opacity: 0, x: -16 }}
                                      animate={{ opacity: 1, x: 0 }}
                                      className="flex gap-4 items-start"
                                    >
                                      <div className="flex-shrink-0 w-10 h-10 rounded-full bg-white flex items-center justify-center text-lg border border-border shadow-sm">
                                        🔍
                                      </div>
                                      <div className="flex-1 p-5 rounded-xl bg-white border border-border border-l-4 border-l-primary shadow-md">
                                        <div className="flex items-center gap-3 mb-3">
                                          <span className="text-xs font-mono font-semibold text-muted-foreground uppercase tracking-wider">
                                            Execute Check
                                          </span>
                                          <span className="px-2.5 py-1 rounded text-xs font-mono bg-primary/10 text-primary border border-primary/20 font-medium">
                                            {step.check}
                                          </span>
                                        </div>
                                        <pre className="p-4 rounded-lg bg-[#0F172A] overflow-x-auto text-sm font-mono text-emerald-400 border border-slate-800 shadow-inner">
                                          <code>{JSON.stringify(step.result, null, 2)}</code>
                                        </pre>
                                      </div>
                                    </motion.div>
                                  );
                                }

                                return null;
                              })}

                              {/* Technical diagnosis + recommendation */}
                              {finalStep.diagnosis && (
                                <div className="rounded-xl bg-white border border-border p-6 space-y-5 shadow-sm mt-8">
                                  <div>
                                    <p className="text-xs font-bold text-primary uppercase tracking-wider mb-2">
                                      Technical Diagnosis
                                    </p>
                                    <p className="text-base text-foreground/90 leading-relaxed">
                                      {finalStep.diagnosis}
                                    </p>
                                  </div>
                                  {finalStep.recommendation && (
                                    <div className="border-t border-border pt-5">
                                      <p className="text-xs font-bold text-primary uppercase tracking-wider mb-2">
                                        Recommended Fix
                                      </p>
                                      <p className="text-base text-foreground/90 leading-relaxed whitespace-pre-line">
                                        {finalStep.recommendation}
                                      </p>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </Card>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Trace steps visible before diagnosis arrives (during reveal) */}
            {!finalStep && (
              <AnimatePresence mode="popLayout">
                {traceSteps.map((step, idx) => {
                  if (step.type === 'reasoning') {
                    return (
                      <motion.div
                        key={`step-${idx}`}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        className="flex gap-4 items-start"
                      >
                        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-[#EBEFF5] flex items-center justify-center text-lg border border-[#D3DCE6] shadow-sm">
                          🤔
                        </div>
                        <div className="flex-1 p-5 rounded-xl bg-[#EBEFF5] border border-[#D3DCE6] border-l-4 border-l-primary/60 text-foreground shadow-sm">
                          <p className="text-base leading-relaxed text-foreground/90">{step.reasoning}</p>
                          {step.hypotheses && step.hypotheses.length > 0 && (
                            <div className="mt-4 pt-4 border-t border-slate-200/60">
                              <p className="text-xs font-semibold text-primary uppercase tracking-wider mb-2">
                                Hypotheses
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {step.hypotheses.map((h, i) => {
                                  const lower = h.toLowerCase();
                                  let style = "bg-white text-slate-600 border-slate-200 shadow-sm";
                                  if (lower.includes('confirmed') || lower.includes('likely') || lower.includes('primary cause')) {
                                    style = "bg-primary/10 text-primary border-primary/20 font-medium";
                                  } else if (lower.includes('ruled out') || lower.includes('unlikely') || lower.includes('not')) {
                                    style = "bg-slate-100 text-slate-400 border-transparent line-through opacity-80";
                                  }
                                  return (
                                    <span key={i} className={`text-xs px-2.5 py-1 rounded-full border ${style}`}>
                                      {h}
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    );
                  }

                  if (step.type === 'check_result') {
                    return (
                      <motion.div
                        key={`step-${idx}`}
                        initial={{ opacity: 0, x: -20 }}
                        animate={{ opacity: 1, x: 0 }}
                        className="flex gap-4 items-start"
                      >
                        <div className="flex-shrink-0 w-10 h-10 rounded-full bg-white flex items-center justify-center text-lg border border-border shadow-sm">
                          🔍
                        </div>
                        <div className="flex-1 p-5 rounded-xl bg-white border border-border border-l-4 border-l-primary shadow-md">
                          <div className="flex items-center gap-3 mb-3">
                            <span className="text-xs font-mono font-semibold text-muted-foreground uppercase tracking-wider">
                              Execute Check
                            </span>
                            <span className="px-2.5 py-1 rounded text-xs font-mono bg-primary/10 text-primary border border-primary/20 font-medium">
                              {step.check}
                            </span>
                          </div>
                          <pre className="p-4 rounded-lg bg-[#0F172A] overflow-x-auto text-sm font-mono text-emerald-400 border border-slate-800 shadow-inner">
                            <code>{JSON.stringify(step.result, null, 2)}</code>
                          </pre>
                        </div>
                      </motion.div>
                    );
                  }

                  return null;
                })}
              </AnimatePresence>
            )}

            <div ref={scrollRef} />
          </div>
        )}
      </div>
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Main />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
