import { createFileRoute, useSearch } from "@tanstack/react-router"
import { BookOpen, Plus, Trash2, Loader2, FileText, Presentation, GitGraph, ArrowLeft } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Network, type Node, type Edge } from "vis-network"
import { DataSet } from "vis-data"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import useCustomToast from "@/hooks/useCustomToast"

export const Route = createFileRoute("/_layout/curriculum")({
  component: Curriculum, head: () => ({ meta: [{ title: "课程管理" }] }),
  validateSearch: (search: Record<string, unknown>) => ({ subject: search.subject as string | undefined }),
})

function Curriculum() {
  const { showSuccessToast } = useCustomToast()
  const [subjects, setSubjects] = useState<any[]>([])
  const [dashboard, setDashboard] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const token = localStorage.getItem("access_token") || ""
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
  const api = (url: string, opts?: any) => fetch(url, { headers: h, ...opts }).then(r => r.ok ? r.json() : Promise.reject(r))

  const { subject: searchSubject } = useSearch({ from: "/_layout/curriculum" })

  useEffect(() => { api("/api/v1/curriculum/subjects").then(d => {
    setSubjects(d.data || []); setLoading(false)
    // Auto-open subject if URL has subject param
    if (searchSubject) {
      const found = d.data?.find((s: any) => s.name === searchSubject)
      if (found) openDashboard(found.id)
    }
  }) }, [searchSubject])

  const openDashboard = (sid: string) => {
    api(`/api/v1/curriculum/dashboard/${sid}`).then(d => setDashboard(d))
  }

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin" /></div>

  // Subject dashboard view
  if (dashboard) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setDashboard(null)}><ArrowLeft className="mr-1 h-4 w-4" />返回</Button>
          <div>
            <h1 className="text-2xl font-bold">{dashboard.subject.name}</h1>
            <p className="text-muted-foreground">{dashboard.subject.description || ""}</p>
          </div>
        </div>

        <Tabs defaultValue="docs">
          <TabsList>
            <TabsTrigger value="docs"><FileText className="mr-1 h-4 w-4" />文档 ({dashboard.documents?.length || 0})</TabsTrigger>
            <TabsTrigger value="plans"><BookOpen className="mr-1 h-4 w-4" />教案 ({dashboard.lesson_plans?.length || 0})</TabsTrigger>
            <TabsTrigger value="ppts"><Presentation className="mr-1 h-4 w-4" />PPT ({dashboard.ppts?.length || 0})</TabsTrigger>
            <TabsTrigger value="graph"><GitGraph className="mr-1 h-4 w-4" />知识图谱 ({dashboard.knowledge_points?.length || 0})</TabsTrigger>
          </TabsList>

          <TabsContent value="docs" className="mt-4">
            <div className="grid gap-2 md:grid-cols-2">
              {dashboard.documents?.map((d: any) => (
                <Card key={d.id}><CardContent className="p-4">
                  <p className="font-medium text-sm">{d.original_filename}</p>
                  <p className="text-xs text-muted-foreground">{d.file_type} · {Math.round(d.file_size/1024)}KB · {d.status}</p>
                  {d.extracted_text && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{d.extracted_text}</p>}
                </CardContent></Card>
              ))}
              {(!dashboard.documents || dashboard.documents.length === 0) && <p className="text-muted-foreground col-span-2 text-center py-8">暂无文档</p>}
            </div>
          </TabsContent>

          <TabsContent value="plans" className="mt-4">
            <div className="grid gap-2 md:grid-cols-2">
              {dashboard.lesson_plans?.map((lp: any) => (
                <Card key={lp.id}><CardContent className="p-4">
                  <p className="font-medium text-sm">{lp.title}</p>
                  <p className="text-xs text-muted-foreground">{lp.subject} · {lp.grade_level || "-"} · {new Date(lp.created_at).toLocaleDateString("zh-CN")}</p>
                  {lp.teaching_objectives && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{lp.teaching_objectives}</p>}
                </CardContent></Card>
              ))}
              {(!dashboard.lesson_plans || dashboard.lesson_plans.length === 0) && <p className="text-muted-foreground col-span-2 text-center py-8">暂无教案</p>}
            </div>
          </TabsContent>

          <TabsContent value="ppts" className="mt-4">
            <div className="grid gap-2 md:grid-cols-2">
              {dashboard.ppts?.map((p: any) => (
                <Card key={p.id}><CardContent className="p-4">
                  <p className="font-medium text-sm">{p.title}</p>
                  <p className="text-xs text-muted-foreground">{p.slide_count}页 · {Math.round(p.file_size/1024)}KB · {new Date(p.created_at).toLocaleDateString("zh-CN")}</p>
                </CardContent></Card>
              ))}
              {(!dashboard.ppts || dashboard.ppts.length === 0) && <p className="text-muted-foreground col-span-2 text-center py-8">暂无PPT</p>}
            </div>
          </TabsContent>

          <TabsContent value="graph" className="mt-4">
            <SubjectGraphView kps={dashboard.knowledge_points || []} subjectName={dashboard.subject.name} />
          </TabsContent>
        </Tabs>
      </div>
    )
  }

  // Subject list view
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><BookOpen className="h-6 w-6" />课程管理</h1>
          <p className="text-muted-foreground">以学科为中心，管理文档、教案、PPT 和知识图谱</p>
        </div>
        <AddSubjectDialog onDone={() => api("/api/v1/curriculum/subjects").then(d => setSubjects(d.data || []))} />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {subjects.map(s => (
          <Card key={s.id} className="cursor-pointer hover:border-primary hover:shadow-md transition-all" onClick={() => openDashboard(s.id)}>
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center justify-between">
                {s.name}
                <Button size="sm" variant="ghost" onClick={async e => {
                  e.stopPropagation()
                  if (!confirm("删除学科？")) return
                  await fetch(`/api/v1/curriculum/subjects/${s.id}`, { method: "DELETE", headers: h })
                  const d = await api("/api/v1/curriculum/subjects"); setSubjects(d.data || [])
                  showSuccessToast("已删除")
                }}><Trash2 className="h-3 w-3 text-destructive" /></Button>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">{s.description || "暂无描述"}</p>
              <p className="text-xs text-muted-foreground mt-2">点击查看相关文档、教案、PPT 和知识图谱 →</p>
            </CardContent>
          </Card>
        ))}
      </div>
      {subjects.length === 0 && (
        <div className="text-center py-12 text-muted-foreground">
          <BookOpen className="h-10 w-10 mx-auto mb-3" />
          <p className="text-lg">暂无学科</p>
          <p>点击右上角「添加学科」创建第一个学科</p>
        </div>
      )}
    </div>
  )
}

function SubjectGraphView({ kps, subjectName }: { kps: any[]; subjectName: string }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const networkRef = useRef<Network | null>(null)

  useEffect(() => {
    if (!containerRef.current || kps.length === 0) return
    // 延迟确保 DOM 渲染完成（Tab 切换时容器可能未显示）
    const timer = setTimeout(() => {
      const container = containerRef.current
      if (!container) return

      const visNodes: Node[] = kps.map((kp: any) => {
        const isKey = kp.is_key_point
        return {
          id: kp.id,
          label: kp.name || "",
          title: `<div style="padding:6px"><b>${kp.name}</b><br/><span style="color:#6b7280">${kp.subject || subjectName} · ${"⭐".repeat(kp.difficulty || 1)}</span>${isKey ? '<br/><span style="color:#e11d48">🔴 核心考点</span>' : ""}</div>`,
          color: {
            background: isKey ? "#fb7185" : "#f9a8d4",
            border: isKey ? "#e11d48" : "#ec4899",
            hover: { background: isKey ? "#fda4af" : "#fbcfe8", border: isKey ? "#be123c" : "#db2777" },
          },
          font: { color: isKey ? "#fff" : "#831843", size: 13, face: "system-ui" },
          shape: "box" as const,
          borderWidth: isKey ? 3 : 2,
          shadow: { enabled: true, color: "rgba(236,72,153,0.12)", size: 6, x: 0, y: 2 },
          margin: { top: 10, right: 14, bottom: 10, left: 14 },
        }
      })

      if (networkRef.current) networkRef.current.destroy()

      const net = new Network(
        container,
        { nodes: new DataSet<Node, "id">(visNodes), edges: new DataSet<Edge, "id">([]) },
        {
          physics: { solver: "forceAtlas2Based" as const, forceAtlas2Based: { gravitationalConstant: -35, centralGravity: 0.005, springLength: 150, springConstant: 0.08, damping: 0.4 }, stabilization: { iterations: 100 } },
          interaction: { hover: true, tooltipDelay: 150 },
          edges: { smooth: { enabled: true, type: "curvedCW" as const, roundness: 0.3 } },
        }
      )
      networkRef.current = net

      // 异步加载关系边
      const token = localStorage.getItem("access_token") || ""
      Promise.all(kps.map(kp =>
        fetch(`/api/v1/knowledge-points/${kp.id}/relations`, { headers: { Authorization: `Bearer ${token}` } })
          .then(r => r.json()).catch(() => [])
      )).then(allRels => {
        const edgesData = (net as any).body.data.edges
        allRels.forEach((rels: any[]) => {
          (rels || []).forEach((r: any) => {
            if (kps.some(k => k.id === r.source_id) && kps.some(k => k.id === r.target_id)) {
              edgesData.add({
                id: `${r.source_id}-${r.target_id}`,
                from: r.source_id, to: r.target_id,
                label: RELATION_LABELS_SUBJECT[r.relation_type] || "",
                arrows: "to",
                color: { color: "#94a3b8" },
                font: { size: 10, color: "#94a3b8", background: "#1e293b" },
              })
            }
          })
        })
      })
    }, 200)

    return () => { clearTimeout(timer); networkRef.current?.destroy(); networkRef.current = null }
  }, [kps, subjectName])

  if (kps.length === 0) return <p className="text-muted-foreground text-center py-8">暂无知识点，请先上传文档生成知识图谱</p>

  return <Card className="w-full h-[500px] overflow-hidden"><div ref={containerRef} className="w-full h-full" /></Card>
}

const RELATION_LABELS_SUBJECT: Record<string, string> = { prerequisite: "前置", contains: "包含", related_to: "关联" }

function AddSubjectDialog({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [desc, setDesc] = useState("")
  const token = localStorage.getItem("access_token") || ""
  const { showSuccessToast } = useCustomToast()

  const submit = async () => {
    if (!name.trim()) return
    await fetch("/api/v1/curriculum/subjects", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ name, description: desc }),
    })
    showSuccessToast("学科已添加"); setOpen(false); setName(""); setDesc(""); onDone()
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus className="mr-1 h-4 w-4" />添加学科</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>添加学科</DialogTitle></DialogHeader>
        <div className="grid gap-3 py-3">
          <div><Label>学科名称 *</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="如：数学" /></div>
          <div><Label>描述</Label><Input value={desc} onChange={e => setDesc(e.target.value)} placeholder="学科描述（可选）" /></div>
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
          <Button onClick={submit} disabled={!name.trim()}>保存</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default Curriculum
