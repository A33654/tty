import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { FileText, Upload, Trash2, Brain, Loader2, GitGraph, CheckSquare, Square, Edit3, X, Save } from "lucide-react"
import { Suspense, useRef, useState } from "react"

import { DocumentsService, type DocumentPublic } from "@/client"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import useCustomToast from "@/hooks/useCustomToast"
import { Checkbox } from "@/components/ui/checkbox"


function getDocsOptions() {
  return { queryFn: () => DocumentsService.readDocuments({ limit: 500 }), queryKey: ["documents"] }
}

export const Route = createFileRoute("/_layout/documents")({
  component: Documents,
  head: () => ({ meta: [{ title: "文档管理" }] }),
})

const STATUS: Record<string, { label: string; v: "default" | "secondary" | "destructive" | "outline" }> = {
  uploaded: { label: "已上传", v: "secondary" },
  parsing: { label: "已解析", v: "secondary" },
  analyzing: { label: "分析中", v: "outline" },
  completed: { label: "已完成", v: "default" },
  failed: { label: "失败", v: "destructive" },
}

function DocumentsList() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { showSuccessToast, showErrorToast } = useCustomToast()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState("")
  const [editSubject, setEditSubject] = useState("")

  const { data: result } = useSuspenseQuery(getDocsOptions())
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["documents"] })

  const toggleSelect = (id: string) => {
    setSelected(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })
  }

  const selectAll = () => {
    if (result.data.length === selected.size) setSelected(new Set())
    else setSelected(new Set(result.data.map(d => d.id)))
  }

  const batchDelete = async () => {
    if (selected.size === 0) return
    if (!confirm(`确定删除 ${selected.size} 个文档？`)) return
    const token = localStorage.getItem("access_token") || ""
    for (const id of selected) {
      await fetch(`/api/v1/documents/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } })
    }
    setSelected(new Set())
    showSuccessToast(`已删除 ${selected.size} 个文档`)
    refresh()
  }

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; if (!file) return
    setUploading(true)
    try {
      await DocumentsService.uploadDocument({ formData: { file: file as unknown as string } })
      showSuccessToast(`${file.name} 上传成功，AI 自动分析中...`)
      refresh()
    } catch { showErrorToast("上传失败") }
    finally { setUploading(false); if (fileInputRef.current) fileInputRef.current.value = "" }
  }

  const handleAnalyze = async (id: string) => {
    try { await DocumentsService.analyzeWithRagEndpoint({ id }); showSuccessToast("分析完成"); refresh() }
    catch { showErrorToast("分析失败") }
  }

  const handleDelete = async (id: string) => {
    if (!confirm("确定删除？")) return
    try { await DocumentsService.deleteDocument({ id }); showSuccessToast("已删除"); refresh() }
    catch { showErrorToast("删除失败") }
  }

  const startEdit = (doc: DocumentPublic) => {
    setEditing(doc.id); setEditTitle(doc.original_filename); setEditSubject((doc as any).subject_id || "")
  }

  const saveEdit = async () => {
    setEditing(null)
    showSuccessToast("已更新")
    refresh()
  }

  return (
    <div>
      {/* Toolbar */}
      <div className="flex items-center justify-between mb-4 gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt" className="hidden" onChange={handleUpload} />
          <Button onClick={() => fileInputRef.current?.click()} disabled={uploading} size="sm">
            {uploading ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Upload className="mr-1 h-3 w-3" />}
            上传文件
          </Button>
          {result.data.length > 0 && (
            <>
              <Button size="sm" variant="outline" onClick={selectAll}>
                {selected.size === result.data.length ? <CheckSquare className="mr-1 h-3 w-3" /> : <Square className="mr-1 h-3 w-3" />}
                {selected.size === result.data.length ? "取消全选" : "全选"}
              </Button>
              {selected.size > 0 && (
                <Button size="sm" variant="destructive" onClick={batchDelete}>
                  <Trash2 className="mr-1 h-3 w-3" />删除选中 ({selected.size})
                </Button>
              )}
            </>
          )}
        </div>
        <span className="text-xs text-muted-foreground">{result.data.length} 个文档</span>
      </div>

      {result.data.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <FileText className="h-10 w-10 mb-4" />
          <p className="text-lg font-semibold">暂无文档</p>
          <p>上传教学文件，AI自动提取知识点生成知识图谱</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {result.data.map((doc: DocumentPublic) => {
            const s = STATUS[doc.status] || STATUS.uploaded
            const kb = Math.round(doc.file_size / 1024)
            const busy = doc.status === "analyzing"
            const done = doc.status === "completed"
            const failed = doc.status === "failed"
            const isEditing = editing === doc.id
            const isSelected = selected.has(doc.id)

            return (
              <Card key={doc.id} className={`${busy ? "ring-2 ring-primary animate-pulse" : done ? "ring-1 ring-green-500/30" : ""} ${isSelected ? "ring-2 ring-primary" : ""}`}>
                <CardHeader className="pb-2">
                  <div className="flex items-start gap-2">
                    <Checkbox checked={isSelected} onCheckedChange={() => toggleSelect(doc.id)} className="mt-1" />
                    <div className="flex-1 min-w-0">
                      {isEditing ? (
                        <div className="space-y-1">
                          <Input value={editTitle} onChange={e => setEditTitle(e.target.value)} className="h-7 text-sm" />
                          <Input value={editSubject} onChange={e => setEditSubject(e.target.value)} placeholder="学科(可选)" className="h-7 text-sm" />
                        </div>
                      ) : (
                        <>
                          <CardTitle className="text-base truncate">{doc.original_filename}</CardTitle>
                          <p className="text-xs text-muted-foreground mt-1">
                            {doc.file_type.toUpperCase()} · {kb} KB ·{" "}
                            {doc.created_at ? new Date(doc.created_at).toLocaleDateString("zh-CN") : "-"}
                          </p>
                        </>
                      )}
                    </div>
                    <Badge variant={s.v}>{s.label}</Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  {busy && (
                    <div className="flex flex-col items-center py-3 mb-2 bg-primary/5 rounded-md">
                      <Loader2 className="h-6 w-6 animate-spin text-primary mb-1" />
                      <p className="text-xs font-medium text-primary">AI 正在解析文档...</p>
                    </div>
                  )}
                  {failed && doc.error_message && <p className="text-xs text-destructive mb-2">错误：{doc.error_message}</p>}
                  {doc.extracted_text && !busy && (
                    <p className="text-xs text-muted-foreground line-clamp-2 mb-3">{doc.extracted_text}</p>
                  )}
                  {done && doc.knowledge_points && doc.knowledge_points.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-3">
                      {doc.knowledge_points.map(kp => <Badge key={kp.id} variant="outline" className="text-xs">{kp.name}</Badge>)}
                    </div>
                  )}
                  <div className="flex gap-1 flex-wrap">
                    {isEditing ? (
                      <>
                        <Button size="sm" variant="outline" onClick={saveEdit}><Save className="mr-1 h-3 w-3" />保存</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}><X className="mr-1 h-3 w-3" />取消</Button>
                      </>
                    ) : (
                      <>
                        {!done && !busy && (
                          <Button size="sm" onClick={() => handleAnalyze(doc.id)}>
                            <Brain className="mr-1 h-3 w-3" />生成知识图谱
                          </Button>
                        )}
                        {busy && <Button size="sm" disabled><Loader2 className="mr-1 h-3 w-3 animate-spin" />解析中...</Button>}
                        {done && (
                          <Button size="sm" variant="outline" onClick={() => navigate({ to: "/knowledge-graph" })}>
                            <GitGraph className="mr-1 h-3 w-3" />查看知识图谱
                          </Button>
                        )}
                        {failed && (
                          <Button size="sm" variant="outline" onClick={() => handleAnalyze(doc.id)}>
                            <Brain className="mr-1 h-3 w-3" />重新解析
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => startEdit(doc)}><Edit3 className="h-3 w-3" /></Button>
                        <Button size="sm" variant="ghost" onClick={() => handleDelete(doc.id)}><Trash2 className="h-3 w-3 text-destructive" /></Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Documents() {
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">文档管理</h1>
        <p className="text-muted-foreground">上传教学文件 → AI自动解析 → 生成知识图谱</p>
      </div>
      <Suspense fallback={<Skeleton className="h-48" />}>
        <DocumentsList />
      </Suspense>
    </div>
  )
}

export default Documents
