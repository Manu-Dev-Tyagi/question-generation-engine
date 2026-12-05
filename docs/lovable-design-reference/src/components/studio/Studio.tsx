import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, BookOpen, Check, CheckCircle2, ChevronLeft, ChevronRight, Download, FileText,
  Info, Loader2, Pencil, RefreshCw, Sparkles, Trash2, Upload, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  buildPlan, chapters, defaultSections, mcqOptions, reviewNotes, sampleMaterials, sampleQuestion,
  sources, topics, totalMarks, totalQuestions,
  type Difficulty, type Material, type PlanItem, type Section,
} from "@/lib/studio-data";

const steps = [
  { n: 1, title: "Curriculum & material", hint: "What the paper covers" },
  { n: 2, title: "Blueprint", hint: "Counts, marks and per-question plan" },
  { n: 3, title: "Paper", hint: "Generate, edit, review, export" },
] as const;

type GenState = "idle" | "loading" | "error" | "done";

export function Studio() {
  const [step, setStep] = useState(1);
  const [board, setBoard] = useState("CBSE");
  const [grade, setGrade] = useState("10");
  const [subject, setSubject] = useState("Science");
  const [picked, setPicked] = useState<string[]>(["ch9", "ch11"]);
  const [materials, setMaterials] = useState<Material[]>(sampleMaterials);
  const [target, setTarget] = useState(40);
  const [sections, setSections] = useState<Section[]>(defaultSections);
  const [plan, setPlan] = useState<PlanItem[]>(() => buildPlan(defaultSections));
  const [planBusy, setPlanBusy] = useState(false);
  const [gen, setGen] = useState<GenState>("idle");
  const [failNext, setFailNext] = useState(false);
  const [texts, setTexts] = useState<Record<string, string>>({});

  const marks = totalMarks(sections);
  const step1Ok = picked.length > 0;
  const step2Ok = marks === target && plan.length > 0;
  const canOpen = (n: number) => n === 1 || (n === 2 && step1Ok) || (n === 3 && step1Ok && step2Ok);

  const regenPlan = () => {
    setPlanBusy(true);
    setTimeout(() => { setPlan(buildPlan(sections)); setPlanBusy(false); }, 900);
  };
  const generate = () => {
    setGen("loading");
    setTimeout(() => {
      if (failNext) { setGen("error"); setFailNext(false); return; }
      setTexts(Object.fromEntries(plan.map((p) => [p.id, sampleQuestion(p)])));
      setGen("done");
    }, 1600);
  };

  return (
    <div className="min-h-screen">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
              <BookOpen className="size-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate font-serif text-lg leading-tight">Question Studio</p>
              <p className="truncate text-xs text-muted-foreground">Unit test · {board} Class {grade} {subject}</p>
            </div>
          </div>
          <span className="shrink-0 rounded-full border border-dashed px-2.5 py-1 text-xs text-muted-foreground">
            Design prototype · sample data
          </span>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Progress" className="lg:sticky lg:top-6 lg:self-start">
          <ol className="grid grid-cols-3 gap-2 lg:grid-cols-1">
            {steps.map((s) => {
              const done = (s.n === 1 && step1Ok && step > 1) || (s.n === 2 && step2Ok && step > 2) || (s.n === 3 && gen === "done");
              const current = step === s.n;
              return (
                <li key={s.n}>
                  <button
                    type="button"
                    disabled={!canOpen(s.n)}
                    onClick={() => setStep(s.n)}
                    aria-current={current ? "step" : undefined}
                    className={cn(
                      "flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors disabled:opacity-50",
                      current ? "border-primary bg-card shadow-sm" : "border-transparent hover:bg-card",
                    )}
                  >
                    <span className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold",
                      done ? "bg-success text-primary-foreground" : current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                    )}>
                      {done ? <Check className="size-3.5" aria-label="Done" /> : s.n}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium leading-tight">{s.title}</span>
                      <span className="hidden text-xs text-muted-foreground sm:block">{s.hint}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
          <div className="mt-4 hidden rounded-lg border bg-card p-3 text-xs lg:block">
            <p className="font-medium">Paper so far</p>
            <dl className="mt-2 space-y-1 text-muted-foreground">
              <div className="flex justify-between"><dt>Chapters</dt><dd>{picked.length}</dd></div>
              <div className="flex justify-between"><dt>Questions</dt><dd>{totalQuestions(sections)}</dd></div>
              <div className="flex justify-between"><dt>Marks</dt><dd className={marks === target ? "text-success" : "text-warning"}>{marks} / {target}</dd></div>
            </dl>
          </div>
        </nav>

        <main className="min-w-0 pb-24">
          {step === 1 && (
            <StepCurriculum {...{ board, setBoard, grade, setGrade, subject, setSubject, picked, setPicked, materials, setMaterials }} />
          )}
          {step === 2 && (
            <StepBlueprint {...{ target, setTarget, sections, setSections, plan, setPlan, planBusy, regenPlan, marks }} />
          )}
          {step === 3 && (
            <StepPaper {...{ gen, generate, failNext, setFailNext, plan, texts, setTexts, marks, board, grade, subject, setStep }} />
          )}
        </main>
      </div>

      <footer className="fixed inset-x-0 bottom-0 border-t bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Button variant="ghost" disabled={step === 1} onClick={() => setStep(step - 1)}>
            <ChevronLeft /> Back
          </Button>
          <p className="min-w-0 truncate text-center text-sm text-muted-foreground" aria-live="polite">
            {step === 1 && (step1Ok ? "Next: set counts and marks" : "Pick at least one chapter to continue")}
            {step === 2 && (step2Ok ? "Blueprint balanced — ready to generate" : `Marks must total ${target} (now ${marks})`)}
            {step === 3 && (gen === "done" ? "Review advisory notes, then export" : "Generate a draft to preview it")}
          </p>
          {step < 3 ? (
            <Button disabled={step === 1 ? !step1Ok : !step2Ok} onClick={() => setStep(step + 1)}>
              Continue <ChevronRight />
            </Button>
          ) : <span className="w-24" />}
        </div>
      </footer>
    </div>
  );
}

function PageHead({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-accent-foreground">{eyebrow}</p>
      <h1 className="mt-1 font-serif text-2xl sm:text-3xl">{title}</h1>
      {children && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{children}</p>}
    </div>
  );
}

function Panel({ title, action, children, className }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border bg-card", className)}>
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Field({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="bg-paper"><SelectValue /></SelectTrigger>
        <SelectContent>{options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

/* ---------------- Step 1 ---------------- */
function StepCurriculum(p: {
  board: string; setBoard: (v: string) => void; grade: string; setGrade: (v: string) => void;
  subject: string; setSubject: (v: string) => void; picked: string[]; setPicked: (v: string[]) => void;
  materials: Material[]; setMaterials: (v: Material[]) => void;
}) {
  const toggle = (id: string) => p.setPicked(p.picked.includes(id) ? p.picked.filter((x) => x !== id) : [...p.picked, id]);
  const retry = (id: string) => {
    p.setMaterials(p.materials.map((m) => (m.id === id ? { ...m, status: "processing" } : m)));
  };
  useEffect(() => {
    if (!p.materials.some((m) => m.status === "processing")) return;
    const t = setTimeout(() => p.setMaterials(p.materials.map((m) => (m.status === "processing" ? { ...m, status: "ready" } : m))), 2200);
    return () => clearTimeout(t);
  }, [p.materials]);
  const addSample = () => p.setMaterials([...p.materials, { id: `m${Date.now()}`, name: "Revision sheet – electric power.pdf", kind: "PDF", pages: 4, status: "processing" }]);

  return (
    <>
      <PageHead eyebrow="Step 1 of 3" title="What should this paper cover?">
        Choose the curriculum, then add your own notes. Questions will lean on your material first.
      </PageHead>
      <div className="space-y-4">
        <Panel title="Curriculum">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="board" label="Board" value={p.board} onChange={p.setBoard} options={["CBSE", "ICSE", "State board"]} />
            <Field id="grade" label="Class" value={p.grade} onChange={p.setGrade} options={["8", "9", "10"]} />
            <Field id="subject" label="Subject" value={p.subject} onChange={p.setSubject} options={["Science", "Mathematics"]} />
          </div>
          <fieldset className="mt-4">
            <legend className="text-sm font-medium">Chapters <span className="font-normal text-muted-foreground">({p.picked.length} selected)</span></legend>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {chapters.map((c) => (
                <label key={c.id} className={cn("flex cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 text-sm", p.picked.includes(c.id) ? "border-primary bg-primary/5" : "bg-paper")}>
                  <Checkbox checked={p.picked.includes(c.id)} onCheckedChange={() => toggle(c.id)} />
                  {c.name}
                </label>
              ))}
            </div>
            {p.picked.length === 0 && (
              <p role="alert" className="mt-2 flex items-center gap-1.5 text-sm text-destructive"><AlertTriangle className="size-4" /> Select at least one chapter.</p>
            )}
          </fieldset>
        </Panel>

        <Panel
          title="Teaching material"
          action={p.materials.length > 0 && <Button size="sm" variant="ghost" onClick={() => p.setMaterials([])}>Clear all</Button>}
        >
          <button type="button" onClick={addSample} className="flex w-full flex-col items-center gap-1 rounded-lg border-2 border-dashed bg-paper px-4 py-5 text-center hover:border-primary">
            <Upload className="size-5 text-primary" aria-hidden />
            <span className="text-sm font-medium">Add notes, worksheets or photos</span>
            <span className="text-xs text-muted-foreground">PDF, DOCX, JPG up to 20 MB · prototype adds a sample file</span>
          </button>
          {p.materials.length === 0 ? (
            <div className="mt-4 rounded-md bg-muted px-4 py-6 text-center">
              <FileText className="mx-auto size-6 text-muted-foreground" aria-hidden />
              <p className="mt-2 text-sm font-medium">No material yet</p>
              <p className="text-xs text-muted-foreground">That's fine — questions will follow the curriculum only. Adding notes keeps them closer to how you teach.</p>
            </div>
          ) : (
            <ul className="mt-3 divide-y rounded-md border bg-paper">
              {p.materials.map((m) => (
                <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="min-w-0">
                      <p className="truncate text-sm">{m.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {m.kind} · {m.pages} {m.pages === 1 ? "page" : "pages"} ·{" "}
                        {m.status === "ready" && <span className="text-success">Ready</span>}
                        {m.status === "processing" && <span className="inline-flex items-center gap-1"><Loader2 className="size-3 animate-spin" /> Reading…</span>}
                        {m.status === "error" && <span className="text-destructive">Couldn't read text — image too blurry</span>}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {m.status === "error" && <Button size="sm" variant="outline" onClick={() => retry(m.id)}><RefreshCw /> Retry</Button>}
                    <Button size="icon" variant="ghost" aria-label={`Remove ${m.name}`} onClick={() => p.setMaterials(p.materials.filter((x) => x.id !== m.id))}><Trash2 /></Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

/* ---------------- Step 2 ---------------- */
const diffTone: Record<Difficulty, string> = { Easy: "bg-success/15 text-success", Medium: "bg-warning/15 text-warning", Hard: "bg-destructive/10 text-destructive" };

function StepBlueprint(p: {
  target: number; setTarget: (n: number) => void; sections: Section[]; setSections: (s: Section[]) => void;
  plan: PlanItem[]; setPlan: (p: PlanItem[]) => void; planBusy: boolean; regenPlan: () => void; marks: number;
}) {
  const upd = (id: string, k: "count" | "marks", v: number) => p.setSections(p.sections.map((s) => (s.id === id ? { ...s, [k]: Math.max(0, Math.min(20, v || 0)) } : s)));
  const updPlan = (id: string, patch: Partial<PlanItem>) => p.setPlan(p.plan.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const stale = totalQuestions(p.sections) !== p.plan.length;
  const diff = p.marks - p.target;
  const mix = useMemo(() => (["Easy", "Medium", "Hard"] as Difficulty[]).map((d) => ({ d, n: p.plan.filter((x) => x.difficulty === d).length })), [p.plan]);

  return (
    <>
      <PageHead eyebrow="Step 2 of 3" title="Shape the paper">
        Set how many questions each section has, then adjust any row of the plan. Nothing is written until you generate.
      </PageHead>
      <div className="space-y-4">
        <Panel title="Counts and marks" action={
          <div className="flex items-center gap-2">
            <Label htmlFor="target" className="text-xs text-muted-foreground">Total marks</Label>
            <Input id="target" type="number" value={p.target} onChange={(e) => p.setTarget(Number(e.target.value) || 0)} className="h-8 w-20 bg-paper" />
          </div>
        }>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr><th className="pb-2 font-medium">Section</th><th className="pb-2 font-medium">Format</th><th className="pb-2 font-medium">Questions</th><th className="pb-2 font-medium">Marks each</th><th className="pb-2 text-right font-medium">Subtotal</th></tr>
              </thead>
              <tbody className="divide-y">
                {p.sections.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 font-medium">{s.label}</td>
                    <td className="py-2 text-muted-foreground">{s.format}</td>
                    <td className="py-2"><Input aria-label={`${s.label} question count`} type="number" value={s.count} onChange={(e) => upd(s.id, "count", Number(e.target.value))} className="h-8 w-16 bg-paper" /></td>
                    <td className="py-2"><Input aria-label={`${s.label} marks each`} type="number" value={s.marks} onChange={(e) => upd(s.id, "marks", Number(e.target.value))} className="h-8 w-16 bg-paper" /></td>
                    <td className="py-2 text-right tabular-nums">{s.count * s.marks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div role="status" className={cn("mt-3 flex items-center gap-2 rounded-md px-3 py-2 text-sm", diff === 0 ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>
            {diff === 0 ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4" />}
            {diff === 0 ? `Balanced: ${p.marks} marks across ${totalQuestions(p.sections)} questions.` : `${Math.abs(diff)} marks ${diff > 0 ? "over" : "short of"} the ${p.target}-mark target.`}
          </div>
        </Panel>

        <Panel title="Per-question plan" action={
          <Button size="sm" variant={stale ? "default" : "outline"} onClick={p.regenPlan} disabled={p.planBusy}>
            {p.planBusy ? <Loader2 className="animate-spin" /> : <RefreshCw />} {stale ? "Rebuild plan to match" : "Suggest a new plan"}
          </Button>
        }>
          {stale && <p className="mb-3 flex items-center gap-1.5 text-sm text-warning"><Info className="size-4" /> Counts changed. Rebuild the plan — your target and sections are kept.</p>}
          <div className="mb-3 flex flex-wrap gap-2 text-xs">
            {mix.map((m) => <span key={m.d} className={cn("rounded-full px-2 py-0.5", diffTone[m.d])}>{m.d} · {m.n}</span>)}
          </div>
          {p.planBusy ? (
            <div className="space-y-2" aria-busy="true" aria-label="Loading plan">
              {Array.from({ length: 5 }).map((_, i) => <div key={i} className="h-10 animate-pulse rounded-md bg-muted" />)}
            </div>
          ) : p.plan.length === 0 ? (
            <p className="rounded-md bg-muted px-4 py-6 text-center text-sm text-muted-foreground">No questions planned. Add questions to a section above.</p>
          ) : (
            <ul className="divide-y rounded-md border bg-paper">
              {p.plan.map((q) => (
                <li key={q.id} className="grid gap-2 px-3 py-2.5 sm:grid-cols-[3rem_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_4rem] sm:items-center">
                  <span className="text-sm font-semibold">Q{q.n}<span className="ml-1 text-xs font-normal text-muted-foreground sm:block sm:ml-0">{q.section} · {q.marks}m</span></span>
                  <PlanSelect label={`Q${q.n} topic`} value={q.topic} options={topics} onChange={(v) => updPlan(q.id, { topic: v })} />
                  <PlanSelect label={`Q${q.n} difficulty`} value={q.difficulty} options={["Easy", "Medium", "Hard"]} onChange={(v) => updPlan(q.id, { difficulty: v as Difficulty })} />
                  <PlanSelect label={`Q${q.n} source`} value={q.source} options={sources} onChange={(v) => updPlan(q.id, { source: v })} />
                  <span className="text-xs text-muted-foreground">{q.format}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

function PlanSelect({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="h-8 text-xs"><SelectValue /></SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/* ---------------- Step 3 ---------------- */
function StepPaper(p: {
  gen: GenState; generate: () => void; failNext: boolean; setFailNext: (b: boolean) => void; plan: PlanItem[];
  texts: Record<string, string>; setTexts: (t: Record<string, string>) => void; marks: number;
  board: string; grade: string; subject: string; setStep: (n: number) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportState, setExportState] = useState<"idle" | "busy" | "done">("idle");
  const [withKey, setWithKey] = useState(true);
  const notes = reviewNotes.filter((n) => !dismissed.includes(n.id) && n.q <= p.plan.length);

  if (p.gen === "idle" || p.gen === "loading" || p.gen === "error") {
    return (
      <>
        <PageHead eyebrow="Step 3 of 3" title="Draft the paper">
          A draft follows your plan exactly: {p.plan.length} questions, {p.marks} marks. You can edit every question afterwards.
        </PageHead>
        <div className="rounded-lg border bg-card p-6 text-center sm:p-10">
          {p.gen === "loading" ? (
            <div role="status" className="mx-auto max-w-sm">
              <Loader2 className="mx-auto size-7 animate-spin text-primary" />
              <p className="mt-3 font-medium">Drafting {p.plan.length} questions…</p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full w-2/3 animate-pulse rounded-full bg-primary" /></div>
              <p className="mt-2 text-xs text-muted-foreground">Prototype: shows sample questions, nothing is generated.</p>
            </div>
          ) : p.gen === "error" ? (
            <div role="alert" className="mx-auto max-w-sm">
              <AlertTriangle className="mx-auto size-7 text-destructive" />
              <p className="mt-3 font-medium">The draft didn't finish</p>
              <p className="mt-1 text-sm text-muted-foreground">Your plan is saved. Try again, or go back and simplify it.</p>
              <div className="mt-4 flex justify-center gap-2">
                <Button variant="outline" onClick={() => p.setStep(2)}>Edit plan</Button>
                <Button onClick={p.generate}><RefreshCw /> Try again</Button>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-sm">
              <Sparkles className="mx-auto size-7 text-accent-foreground" />
              <p className="mt-3 font-medium">Ready when you are</p>
              <p className="mt-1 text-sm text-muted-foreground">You'll see a full preview before anything is exported.</p>
              <Button className="mt-4" size="lg" onClick={p.generate}>Generate draft</Button>
              <label className="mt-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Checkbox checked={p.failNext} onCheckedChange={(v) => p.setFailNext(v === true)} /> Prototype: simulate a failure
              </label>
            </div>
          )}
        </div>
      </>
    );
  }

  const bySection = ["A", "B", "C", "D"].map((s) => ({ s, items: p.plan.filter((q) => q.section === s) })).filter((x) => x.items.length);
  const doExport = () => { setExportState("busy"); setTimeout(() => setExportState("done"), 1200); };

  return (
    <>
      <PageHead eyebrow="Step 3 of 3" title="Preview and refine">
        Click any question to edit it. Review notes on the right are suggestions — you decide what changes.
      </PageHead>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
        <article aria-label="Question paper preview" className="rounded-lg border bg-paper px-5 py-6 shadow-sm sm:px-10 sm:py-10">
          <header className="border-b pb-4 text-center">
            <p className="text-xs uppercase tracking-widest text-muted-foreground">{p.board} · Class {p.grade}</p>
            <h2 className="mt-1 font-serif text-2xl">{p.subject} — Unit Test</h2>
            <p className="mt-1 text-sm text-muted-foreground">Time: 1½ hours · Maximum marks: {p.marks}</p>
          </header>
          {bySection.map(({ s, items }) => (
            <section key={s} className="mt-6">
              <h3 className="font-serif text-base">Section {s} <span className="font-sans text-xs text-muted-foreground">· {items[0]!.format}, {items[0]!.marks} mark{items[0]!.marks > 1 ? "s" : ""} each</span></h3>
              <ol className="mt-2 space-y-1">
                {items.map((q) => (
                  <li key={q.id} className="group rounded-md px-2 py-2 hover:bg-muted/60">
                    {editing === q.id ? (
                      <div className="space-y-2">
                        <Label htmlFor={`edit-${q.id}`} className="text-xs">Edit Q{q.n}</Label>
                        <Textarea id={`edit-${q.id}`} value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} />
                        <div className="flex gap-2">
                          <Button size="sm" onClick={() => { p.setTexts({ ...p.texts, [q.id]: draft }); setEditing(null); }}>Save</Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-[2rem_minmax(0,1fr)_auto] gap-2 text-sm leading-relaxed">
                        <span className="font-semibold">{q.n}.</span>
                        <div>
                          <p>{p.texts[q.id]}</p>
                          {q.format === "MCQ" && <p className="mt-1 grid grid-cols-2 gap-x-4 text-muted-foreground sm:grid-cols-4">{mcqOptions.map((o) => <span key={o}>{o}</span>)}</p>}
                          <p className="mt-1 text-xs text-muted-foreground">{q.topic} · {q.difficulty} · {q.source}</p>
                        </div>
                        <div className="flex items-start gap-1">
                          <span className="text-xs text-muted-foreground">[{q.marks}]</span>
                          <Button size="icon" variant="ghost" className="size-7" aria-label={`Edit question ${q.n}`} onClick={() => { setEditing(q.id); setDraft(p.texts[q.id] ?? ""); }}><Pencil className="size-3.5" /></Button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </article>

        <aside className="space-y-4 xl:sticky xl:top-6 xl:self-start">
          <Panel title="Review notes">
            <p className="mb-3 flex gap-1.5 rounded-md bg-accent px-2.5 py-2 text-xs text-accent-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" /> Advisory only. These are automated suggestions and may be wrong — your judgement decides.
            </p>
            {notes.length === 0 ? (
              <p className="py-3 text-center text-sm text-muted-foreground">No open notes.</p>
            ) : (
              <ul className="space-y-2">
                {notes.map((n) => (
                  <li key={n.id} className="rounded-md border bg-paper p-2.5 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">{n.kind} · Q{n.q}</span>
                      <Button size="icon" variant="ghost" className="size-6" aria-label={`Dismiss note on Q${n.q}`} onClick={() => setDismissed([...dismissed, n.id])}><X className="size-3.5" /></Button>
                    </div>
                    <p className="mt-1 text-muted-foreground">{n.text}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Button className="w-full" size="lg" onClick={() => { setExportState("idle"); setExportOpen(true); }}><Download /> Export paper</Button>
          <Button className="w-full" variant="outline" onClick={p.generate}><RefreshCw /> Redraft all</Button>
        </aside>
      </div>

      <Dialog open={exportOpen} onOpenChange={setExportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Export paper</DialogTitle>
            <DialogDescription>{p.plan.length} questions · {p.marks} marks. {notes.length > 0 && `${notes.length} review notes still open — that's okay.`}</DialogDescription>
          </DialogHeader>
          {exportState === "done" ? (
            <p role="status" className="flex items-center gap-2 rounded-md bg-success/10 px-3 py-3 text-sm text-success"><CheckCircle2 className="size-4" /> Prototype: export would download here.</p>
          ) : (
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={withKey} onCheckedChange={(v) => setWithKey(v === true)} /> Include answer key on a separate page</label>
          )}
          <DialogFooter>
            {exportState === "done" ? <Button onClick={() => setExportOpen(false)}>Done</Button> : (
              <>
                <Button variant="outline" disabled={exportState === "busy"} onClick={doExport}>Word (.docx)</Button>
                <Button disabled={exportState === "busy"} onClick={doExport}>{exportState === "busy" && <Loader2 className="animate-spin" />} PDF</Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

