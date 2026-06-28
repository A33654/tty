import { useSuspenseQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { Upload, Sparkles, Download, Loader2, BookOpen, Presentation, Plus, X, Trash2 } from "lucide-react"
import { Suspense, useEffect, useRef, useState } from "react"
import RichEditor from "@/components/LessonPlans/RichEditor"

import { LessonPlansService, type LessonPlanPublic } from "@/client"
import { DataTable } from "@/components/Common/DataTable"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { LoadingButton } from "@/components/ui/loading-button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import useCustomToast from "@/hooks/useCustomToast"
import type { ColumnDef } from "@tanstack/react-table"

function getQueryOptions() {
  return { queryFn: () => LessonPlansService.readLessonPlans({ limit: 100 }), queryKey: ["lesson-plans"] }
}

export const Route = createFileRoute("/_layout/lesson-plans")({
  component: LessonPlans,
  head: () => ({ meta: [{ title: "教案管理" }] }),
})

// ==================== 上传 + 概括 ====================

function SummarizePanel({ onDone }: { onDone: (summary: string) => void }) {
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ summary: string; key_topics: string[]; suggested_approach: string } | null>(null)
  const [uploadedFile, setUploadedFile] = useState<File | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const { showErrorToast } = useCustomToast()

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploadedFile(file)
    setLoading(true)
    try {
      const token = localStorage.getItem("access_token") || ""
      const fd = new FormData(); fd.append("file", file)
      const resp = await fetch("/api/v1/summarize/", {
        method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd,
      })
      if (!resp.ok) throw new Error(await resp.text())
      const data = await resp.json()
      setResult(data as { summary: string; key_topics: string[]; suggested_approach: string })
      onDone((data as { summary: string }).summary)
    } catch (err) {
      showErrorToast(`概括失败: ${err instanceof Error ? err.message : "未知错误"}`)
    } finally {
      setLoading(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5" />上传文件并概括</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <input ref={fileRef} type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={handleFile} />
        <Button onClick={() => fileRef.current?.click()} disabled={loading} className="w-full">
          {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
          {loading ? "AI正在概括..." : "上传教学文件"}
        </Button>

        {result && (
          <div className="space-y-3">
            <div>
              <Label className="text-xs text-muted-foreground">AI 概括</Label>
              <div className="mt-1 p-3 bg-muted/50 rounded-md text-sm max-h-32 overflow-y-auto border whitespace-pre-wrap">
                {result.summary}
              </div>
            </div>
            {result.key_topics.length > 0 && (
              <div>
                <Label className="text-xs text-muted-foreground">关键主题</Label>
                <div className="flex flex-wrap gap-1 mt-1">
                  {result.key_topics.map(t => <Badge key={t} variant="secondary" className="text-xs">{t}</Badge>)}
                </div>
              </div>
            )}
            {result.suggested_approach && (
              <div>
                <Label className="text-xs text-muted-foreground">教学建议</Label>
                <p className="mt-1 text-xs text-muted-foreground">{result.suggested_approach}</p>
              </div>
            )}
            <GeneratePPTButton file={uploadedFile} />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ==================== AI 生成教案 ====================

function GeneratePanel({ summary }: { summary: string }) {
  const [subject, setSubject] = useState("")
  const [gradeLevel, setGradeLevel] = useState("初中")
  const [style, setStyle] = useState("")
  const [requirements, setRequirements] = useState("")
  const [genResult, setGenResult] = useState<{ id: string; title: string; raw_text: string } | null>(null)
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()

  const mutation = useMutation({
    mutationFn: () =>
      LessonPlansService.aiGenerateLessonPlan({
        requestBody: { subject, grade_level: gradeLevel, style, requirements, summary_text: summary, knowledge_point_ids: [], extra_context: "" },
      }),
    onSuccess: (data) => {
      setGenResult(data as unknown as { id: string; title: string; raw_text: string })
      showSuccessToast("教案生成成功")
      queryClient.invalidateQueries({ queryKey: ["lesson-plans"] })
    },
    onError: (err: Error) => showErrorToast(`生成失败: ${err.message}`),
  })

  const handleExport = () => {
    if (!genResult?.id) return
    const token = localStorage.getItem("access_token") || ""
    const a = document.createElement("a")
    a.href = `/api/v1/lesson-plans/${genResult.id}/export?token=${encodeURIComponent(token)}`
    a.download = `${genResult.title}.docx`
    a.click()
    showSuccessToast("开始下载")
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" />AI 生成教案</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>学科 *</Label>
            <Input placeholder="如：物理" value={subject} onChange={e => setSubject(e.target.value)} />
          </div>
          <div>
            <Label>学段</Label>
            <Input placeholder="初中 / 高中" value={gradeLevel} onChange={e => setGradeLevel(e.target.value)} />
          </div>
        </div>
        <div>
          <Label>教学风格</Label>
          <Input placeholder="如：探究式教学、启发式" value={style} onChange={e => setStyle(e.target.value)} />
        </div>
        <div>
          <Label>具体要求</Label>
          <textarea
            className="flex min-h-[60px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            placeholder="如：包含实验环节、小组讨论、课时45分钟..."
            value={requirements}
            onChange={e => setRequirements(e.target.value)}
          />
        </div>
        <LoadingButton onClick={() => mutation.mutate()} loading={mutation.isPending} disabled={!subject} className="w-full">
          <Sparkles className="mr-2 h-4 w-4" />生成教案
        </LoadingButton>

        {genResult && (
          <div className="space-y-3 border-t pt-4">
            <Label className="text-xs text-muted-foreground">编辑教案：{genResult.title}</Label>
            <RichEditor
              content={genResult.raw_text}
              onChange={(html) => setGenResult(prev => prev ? { ...prev, raw_text: html } : null)}
            />
            <Button onClick={handleExport} className="w-full">
              <Download className="mr-2 h-4 w-4" />导出 DOCX
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

// ==================== 历史列表 ====================

const columns = (onEditLP: (lp: LessonPlanPublic) => void): ColumnDef<LessonPlanPublic>[] => [
  { accessorKey: "title", header: "标题", cell: ({ row }) => <span className="font-medium cursor-pointer hover:text-pink-500 hover:underline" onClick={() => onEditLP(row.original)}>{row.original.title}</span> },
  { accessorKey: "subject", header: "学科" },
  { accessorKey: "grade_level", header: "学段", cell: ({ row }) => <span>{row.original.grade_level || "-"}</span> },
  {
    accessorKey: "created_at", header: "创建时间",
    cell: ({ row }) => <span>{row.original.created_at ? new Date(row.original.created_at).toLocaleDateString("zh-CN") : "-"}</span>,
  },
  {
    id: "actions", header: () => <span className="sr-only">操作</span>,
    cell: ({ row }) => <ExportBtn id={row.original.id} title={row.original.title} />,
  },
]

function GeneratePPTButton({ file }: { file: File | null }) {
  const [loading, setLoading] = useState(false)
  const { showSuccessToast, showErrorToast } = useCustomToast()

  const handleGeneratePPT = async () => {
    if (!file) { showErrorToast("请先上传文件"); return }
    setLoading(true)
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("style", "professional"); fd.append("slide_count", "8")
      const token = localStorage.getItem("access_token") || ""
      const resp = await fetch("/api/v1/summarize/generate-ppt", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd })
      if (!resp.ok) throw new Error(await resp.text())
      const blob = await resp.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a"); a.href = url; a.download = `${file.name.replace(/\.[^.]+$/, "")}.pptx`; a.click()
      URL.revokeObjectURL(url)
      showSuccessToast("PPT 生成成功")
    } catch (err) { showErrorToast(`PPT生成失败: ${err instanceof Error ? err.message : ""}`) }
    finally { setLoading(false) }
  }

  return (
    <Button variant="outline" onClick={handleGeneratePPT} disabled={loading} className="w-full">
      {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Presentation className="mr-2 h-4 w-4" />}
      {loading ? "正在生成PPT..." : "生成 PPT"}
    </Button>
  )
}

function ExportBtn({ id, title }: { id: string; title: string }) {
  const handleExport = () => {
    const token = localStorage.getItem("access_token") || ""
    const a = document.createElement("a")
    a.href = `/api/v1/lesson-plans/${id}/export?token=${encodeURIComponent(token)}`
    a.download = `${title}.docx`
    a.click()
  }
  return (
    <div className="flex justify-end">
      <Button size="sm" variant="outline" onClick={handleExport}><Download className="h-3 w-3" /></Button>
    </div>
  )
}

function HistoryTable({ onEditLP }: { onEditLP: (lp: LessonPlanPublic) => void }) {
  const { data: result } = useSuspenseQuery(getQueryOptions())
  if (result.data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
        <BookOpen className="h-8 w-8 mb-4" />
        <p className="text-lg font-semibold">暂无教案</p>
      </div>
    )
  }
  return <DataTable columns={columns(onEditLP)} data={result.data} />
}

function PptListTab() {
  const [ppts, setPpts] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [editingPpt, setEditingPpt] = useState<any>(null)
  const { showSuccessToast } = useCustomToast()

  const fetchPpts = async () => {
    setLoading(true)
    try {
      const token = localStorage.getItem("access_token") || ""
      const r = await fetch("/api/v1/summarize/ppt-list", { headers: { Authorization: `Bearer ${token}` } })
      if (r.ok) {
        const d = await r.json()
        setPpts(d.data || [])
      }
    } catch { /* ignore */ }
    finally { setLoading(false) }
  }

  useEffect(() => { fetchPpts() }, [])

  const exportPpt = (id: string, title: string) => {
    const token = localStorage.getItem("access_token") || ""
    const a = document.createElement("a")
    a.href = `/api/v1/summarize/ppt/${id}/export?token=${encodeURIComponent(token)}`
    a.download = `${title}.pptx`
    a.click()
    showSuccessToast("开始下载")
  }

  if (loading) return <Skeleton className="h-48" />
  if (ppts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
        <Presentation className="h-8 w-8 mb-4" />
        <p className="text-lg font-semibold">暂无PPT</p>
        <p>在「创建教案」页面上传文件后点击「生成PPT」</p>
      </div>
    )
  }

  return (
    <>
      <div className="grid gap-3">
        {ppts.map(ppt => (
          <Card key={ppt.id} className="cursor-pointer hover:border-pink-300 hover:shadow-md transition-all" onClick={() => setEditingPpt(ppt)}>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="font-medium hover:text-pink-500">{ppt.title}</p>
                <p className="text-xs text-muted-foreground">
                  {ppt.original_filename} · {ppt.slide_count}页 · {Math.round(ppt.file_size / 1024)}KB ·{" "}
                  {ppt.created_at ? new Date(ppt.created_at).toLocaleDateString("zh-CN") : "-"}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => exportPpt(ppt.id, ppt.title)}>
                <Download className="mr-1 h-3 w-3" />导出
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
      {editingPpt && <EditPptDialog ppt={editingPpt} onClose={() => setEditingPpt(null)} />}
    </>
  )
}

function EditPptDialog({ ppt, onClose }: { ppt: any; onClose: () => void }) {
  const [slides, setSlides] = useState<any[]>(() => {
    try { return JSON.parse(ppt.slides_json || "[]") } catch { return [] }
  })
  const [activeIdx, setActiveIdx] = useState(0)
  const [style, setStyle] = useState(ppt.style || "professional")
  const [saving, setSaving] = useState(false)
  const { showSuccessToast } = useCustomToast()

  const activeSlide = slides[activeIdx] || { title: "", bullets: [] }

  const updateSlide = (field: string, value: string) => {
    setSlides(prev => prev.map((s, i) => i === activeIdx ? { ...s, [field]: value } : s))
  }

  const updateBullet = (bi: number, value: string) => {
    setSlides(prev => prev.map((s, i) => i === activeIdx ? { ...s, bullets: s.bullets.map((b: string, j: number) => j === bi ? value : b) } : s))
  }

  const addBullet = () => setSlides(prev => prev.map((s, i) => i === activeIdx ? { ...s, bullets: [...s.bullets, ""] } : s))
  const removeBullet = (bi: number) => setSlides(prev => prev.map((s, i) => i === activeIdx ? { ...s, bullets: s.bullets.filter((_: any, j: number) => j !== bi) } : s))
  const addSlide = () => { const s = { title: "新页面", bullets: ["要点"] }; setSlides(prev => [...prev, s]); setActiveIdx(slides.length) }
  const removeSlide = (idx: number) => {
    setSlides(prev => prev.filter((_, i) => i !== idx))
    if (activeIdx >= slides.length - 1) setActiveIdx(Math.max(0, slides.length - 2))
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const token = localStorage.getItem("access_token") || ""
      const r = await fetch(`/api/v1/summarize/ppt/${ppt.id}/save`, {
        method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ slides, style }),
      })
      if (r.ok) {
        const blob = await r.blob(); const url = URL.createObjectURL(blob)
        const a = document.createElement("a"); a.href = url; a.download = ppt.title + ".pptx"; a.click()
        URL.revokeObjectURL(url); showSuccessToast("已保存并下载"); onClose()
      }
    } catch { showSuccessToast("保存失败") } finally { setSaving(false) }
  }

  const handleExport = () => { const a = document.createElement("a"); a.href = "/api/v1/summarize/ppt/" + ppt.id + "/export"; a.download = ppt.title + ".pptx"; a.click() }

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-5xl max-h-[92vh] p-0 gap-0">
        {/* 顶部工具栏 */}
        <div className="flex items-center justify-between px-4 py-2 border-b bg-muted/30">
          <div className="flex items-center gap-3">
            <DialogTitle className="text-base">{ppt.title}</DialogTitle>
            <select value={style} onChange={e => setStyle(e.target.value)} className="h-7 rounded border px-2 text-xs">
              <option value="professional">专业</option><option value="creative">创意</option>
              <option value="minimal">简约</option><option value="academic">学术</option><option value="colorful">多彩</option>
            </select>
            <span className="text-xs text-muted-foreground">{slides.length} 页</span>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={handleExport}><Download className="mr-1 h-3 w-3" />导出</Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>{saving ? "保存中..." : "保存并下载"}</Button>
          </div>
        </div>

        {/* 主体：左侧缩略图 + 右侧编辑区 */}
        <div className="flex h-[75vh]">
          {/* 左侧缩略图栏 */}
          <div className="w-48 border-r bg-muted/20 overflow-y-auto p-2 space-y-2 shrink-0">
            {slides.map((s, i) => (
              <div
                key={i}
                onClick={() => setActiveIdx(i)}
                className={`cursor-pointer rounded border-2 p-2 transition-all ${
                  i === activeIdx ? "border-pink-400 bg-pink-50 shadow-sm" : "border-transparent hover:border-gray-200 bg-white"
                }`}
              >
                <div className="text-[10px] text-muted-foreground mb-1">第 {i + 1} 页</div>
                <div className="text-xs font-bold truncate">{s.title || "无标题"}</div>
                <div className="text-[10px] text-muted-foreground truncate mt-0.5">{(s.bullets || [])[0] || ""}</div>
              </div>
            ))}
            <Button size="sm" variant="ghost" onClick={addSlide} className="w-full text-xs"><Plus className="h-3 w-3 mr-1" />添加</Button>
          </div>

          {/* 右侧幻灯片编辑区 */}
          <div className="flex-1 flex flex-col">
            {/* 幻灯片预览 */}
            <div className="flex-1 flex items-center justify-center p-6 bg-gray-100">
              <div className="w-full max-w-2xl aspect-[16/10] bg-white rounded-lg shadow-xl overflow-hidden flex flex-col">
                {/* 标题栏 */}
                <div className="bg-gradient-to-r from-pink-400 to-pink-300 px-8 py-4 flex items-center justify-between">
                  <span className="text-white text-sm font-medium">幻灯片 {activeIdx + 1}</span>
                  {slides.length > 1 && (
                    <Button size="sm" variant="ghost" className="text-white hover:bg-pink-500 h-7 text-xs" onClick={() => removeSlide(activeIdx)}>
                      <Trash2 className="h-3 w-3 mr-1" />删除此页
                    </Button>
                  )}
                </div>
                {/* 内容区 */}
                <div className="flex-1 p-8 overflow-y-auto">
                  <input
                    value={activeSlide.title || ""}
                    onChange={e => updateSlide("title", e.target.value)}
                    className="w-full text-2xl font-bold border-0 border-b-2 border-pink-200 pb-3 mb-6 focus:border-pink-400 outline-none bg-transparent"
                    placeholder="点击输入标题"
                  />
                  <div className="space-y-3">
                    {(activeSlide.bullets || []).map((b: string, bi: number) => (
                      <div key={bi} className="flex items-start gap-3 group">
                        <span className="text-pink-400 font-bold text-xl leading-relaxed">•</span>
                        <input
                          value={b}
                          onChange={e => updateBullet(bi, e.target.value)}
                          className="flex-1 border-0 border-b border-transparent hover:border-pink-100 focus:border-pink-300 py-2 outline-none bg-transparent text-base"
                          placeholder="输入要点内容..."
                        />
                        <Button size="sm" variant="ghost" className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 mt-1" onClick={() => removeBullet(bi)}>
                          <X className="h-3 w-3 text-muted-foreground" />
                        </Button>
                      </div>
                    ))}
                  </div>
                  <Button size="sm" variant="ghost" onClick={addBullet} className="mt-4 text-pink-500">
                    <Plus className="h-3 w-3 mr-1" />添加要点
                  </Button>
                </div>
              </div>
            </div>
            {/* 底部页码 */}
            <div className="flex items-center justify-center gap-2 py-2 bg-muted/30 border-t">
              <Button size="sm" variant="ghost" disabled={activeIdx === 0} onClick={() => setActiveIdx(activeIdx - 1)}>上一页</Button>
              <span className="text-xs text-muted-foreground">{activeIdx + 1} / {slides.length}</span>
              <Button size="sm" variant="ghost" disabled={activeIdx === slides.length - 1} onClick={() => setActiveIdx(activeIdx + 1)}>下一页</Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function LessonPlans() {
  const [summary, setSummary] = useState("")
  const [editingLp, setEditingLp] = useState<LessonPlanPublic | null>(null)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">教案管理</h1>
        <p className="text-muted-foreground">上传文件 → AI概括 → 填表单 → 生成教案 → 导出</p>
      </div>
      <Tabs defaultValue="create">
        <TabsList>
          <TabsTrigger value="create"><Sparkles className="mr-2 h-4 w-4" />创建教案</TabsTrigger>
          <TabsTrigger value="history"><BookOpen className="mr-2 h-4 w-4" />教案列表</TabsTrigger>
          <TabsTrigger value="ppt"><Presentation className="mr-2 h-4 w-4" />PPT列表</TabsTrigger>
        </TabsList>
        <TabsContent value="create" className="mt-4 space-y-4">
          <SummarizePanel onDone={setSummary} />
          <GeneratePanel summary={summary} />
        </TabsContent>
        <TabsContent value="history" className="mt-4">
          <Suspense fallback={<Skeleton className="h-48" />}>
            <HistoryTable onEditLP={setEditingLp} />
          </Suspense>
        </TabsContent>
        <TabsContent value="ppt" className="mt-4">
          <PptListTab />
        </TabsContent>
      </Tabs>
      {editingLp && <EditLpDialog lp={editingLp} onClose={() => setEditingLp(null)} />}
    </div>
  )
}



// ==================== 教案编辑弹窗 ====================

function EditLpDialog({ lp, onClose }: { lp: any; onClose: () => void }) {
  const queryClient = useQueryClient()
  const { showSuccessToast } = useCustomToast()
  const [content, setContent] = useState(lp.teaching_process || lp.teaching_objectives || "")
  const [title, setTitle] = useState(lp.title)
  const [saving, setSaving] = useState(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const autoSave = (html: string) => {
    setContent(html)
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      localStorage.setItem("lp-draft-" + lp.id, html)
    }, 3000)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const token = localStorage.getItem("access_token") || ""
      await fetch("/api/v1/lesson-plans/" + lp.id, {
        method: "PUT",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ title, teaching_process: content, knowledge_point_ids: null }),
      })
      queryClient.invalidateQueries({ queryKey: ["lesson-plans"] })
      showSuccessToast("已保存")
      onClose()
    } catch { showSuccessToast("保存失败") }
    finally { setSaving(false) }
  }

  const handleExport = () => {
    const a = document.createElement("a")
    a.href = "/api/v1/lesson-plans/" + lp.id + "/export"
    a.download = (lp.title || "教案") + ".docx"; a.click()
  }

  useEffect(() => {
    const draft = localStorage.getItem("lp-draft-" + lp.id)
    if (draft) setContent(draft)
  }, [lp.id])

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle><Input value={title} onChange={e => setTitle(e.target.value)} className="text-lg font-bold border-0 p-0" /></DialogTitle>
          <DialogDescription>{lp.subject} · {lp.grade_level || "-"}</DialogDescription>
        </DialogHeader>
        <RichEditor content={content} onChange={autoSave} placeholder="编辑教案..." />
        <DialogFooter className="flex gap-2">
          <Button variant="outline" onClick={onClose}>关闭</Button>
          <Button variant="outline" onClick={handleExport}><Download className="mr-1 h-3 w-3" />导出</Button>
          <Button onClick={handleSave} disabled={saving}>{saving ? "保存中..." : "保存"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default LessonPlans
