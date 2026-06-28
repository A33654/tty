import { useSuspenseQuery, useQuery } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import { GitGraph, Table2 } from "lucide-react"
import { Suspense, useEffect, useRef, useState } from "react"
import { Network, type Node, type Edge } from "vis-network"
import { DataSet } from "vis-data"

import { KnowledgePointsService } from "@/client"
import { DataTable } from "@/components/Common/DataTable"
import AddKnowledgePoint from "@/components/KnowledgeGraph/AddKnowledgePoint"
import { createColumns } from "@/components/KnowledgeGraph/columns"
import PendingKnowledgePoints from "@/components/KnowledgeGraph/PendingKnowledgePoints"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"

const RELATION_LABELS: Record<string, string> = {
  prerequisite: "前置", contains: "包含", related_to: "关联",
}
const RELATION_COLORS: Record<string, { color: string; dashes: boolean }> = {
  prerequisite: { color: "#f59e0b", dashes: false },
  contains: { color: "#ec4899", dashes: false },
  related_to: { color: "#a78bfa", dashes: false },
}

const NODE_COLORS = {
  normal: { bg: "#f9a8d4", border: "#ec4899", hoverBg: "#fbcfe8", hoverBorder: "#db2777", font: "#831843" },
  key: { bg: "#fb7185", border: "#e11d48", hoverBg: "#fda4af", hoverBorder: "#be123c", font: "#fff" },
}

function getKPsQueryOptions() {
  return { queryFn: () => KnowledgePointsService.readKnowledgePoints({ limit: 500 }), queryKey: ["knowledge-points"] }
}

export const Route = createFileRoute("/_layout/knowledge-graph")({
  component: KnowledgeGraph,
  head: () => ({ meta: [{ title: "知识图谱" }] }),
})

function FullGraphView() {
  const containerRef = useRef<HTMLDivElement>(null)
  const networkRef = useRef<Network | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<{ name: string; subject: string; description: string; relations: { source_id: string; target_id: string; relation_type: string }[] } | null>(null)

  const { data, isLoading, error } = useQuery({
    queryFn: () => KnowledgePointsService.getFullGraph(),
    queryKey: ["knowledge-points", "full-graph"],
  })

  // Fetch node details when clicked
  useEffect(() => {
    if (!selectedId) { setDetail(null); return }
    const token = localStorage.getItem("access_token") || ""
    Promise.all([
      fetch(`/api/v1/knowledge-points/${selectedId}`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
      fetch(`/api/v1/knowledge-points/${selectedId}/relations`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
    ]).then(([kp, rels]) => {
      setDetail({
        name: kp.name || "",
        subject: kp.subject || "",
        description: kp.description || "",
        relations: Array.isArray(rels) ? rels : [],
      })
    }).catch(() => setDetail(null))
  }, [selectedId])

  useEffect(() => {
    if (!containerRef.current || !data?.nodes || data.nodes.length === 0) return

    const nodes = data.nodes
    const edges = data.edges || []

    const visNodes: Node[] = nodes.map((n: Record<string, unknown>) => {
      const isKey = n.is_key_point as boolean
      const c = isKey ? NODE_COLORS.key : NODE_COLORS.normal
      return {
        id: n.id as string,
        label: (n.name as string) || "",
        title: `<div style="padding:8px;font-family:sans-serif"><b style="font-size:15px;color:${c.border}">${n.name}</b><br/><span style="color:#6b7280">${n.subject || ""} · 难度 ${"⭐".repeat((n.difficulty as number) || 1)}</span>${isKey ? '<br/><span style="color:#e11d48;font-weight:bold">🔴 核心考点</span>' : ""}<br/><span style="color:#9ca3af;font-size:12px">${((n.description as string) || "").slice(0, 60)}</span></div>`,
        color: { background: c.bg, border: c.border, hover: { background: c.hoverBg, border: c.hoverBorder }, highlight: { background: c.hoverBg, border: c.border } },
        font: { color: c.font, size: 13, face: "system-ui, sans-serif", bold: { color: c.font } },
        shape: "box",
        borderWidth: isKey ? 3 : 2,
        shadow: { enabled: true, color: "rgba(236,72,153,0.15)", size: 8, x: 0, y: 2 },
        margin: { top: 10, right: 16, bottom: 10, left: 16 },
        widthConstraint: { minimum: 60, maximum: 180 },
      }
    })
    const visEdges: Edge[] = edges.map((e: Record<string, unknown>) => ({
      id: `${e.source_id}-${e.target_id}`,
      from: e.source_id as string,
      to: e.target_id as string,
      label: RELATION_LABELS[e.relation_type as string] || "",
      arrows: { to: { enabled: true, scaleFactor: 0.8 } },
      color: RELATION_COLORS[e.relation_type as string] || { color: "#d1d5db", dashes: false },
      width: 2,
      font: { size: 11, color: "#9ca3af", background: "#fff", strokeWidth: 0 },
      smooth: { enabled: true, type: "curvedCW" as const, roundness: 0.3 },
    }))

    if (networkRef.current) networkRef.current.destroy()
    const net = new Network(
      containerRef.current,
      { nodes: new DataSet<Node, "id">(visNodes), edges: new DataSet<Edge, "id">(visEdges) },
      {
        physics: {
          solver: "forceAtlas2Based" as const,
          forceAtlas2Based: { gravitationalConstant: -35, centralGravity: 0.005, springLength: 150, springConstant: 0.08, damping: 0.4 },
          stabilization: { iterations: 100 },
        },
        interaction: { hover: true, tooltipDelay: 150, zoomView: true, dragView: true },
        edges: { smooth: { enabled: true, type: "curvedCW" as const, roundness: 0.3 } },
        layout: { improvedLayout: true },
      }
    )
    networkRef.current = net

    // Click handler: select node, Shift+click for relation
    let firstNode: string | null = null
    net.on("click", (params: { nodes: string[]; event: any }) => {
      const nid = params.nodes[0] as string | undefined
      const shift = params.event?.srcEvent?.shiftKey

      if (nid && shift) {
        // Shift+click: relation creation
        if (!firstNode) {
          firstNode = nid
          const nds = (net as any).body.data.nodes
          nds.update({ id: nid, borderWidth: 3, color: { background: "#f59e0b", border: "#d97706" } })
        } else if (firstNode !== nid) {
          const type = prompt("关系类型: prerequisite=前置, contains=包含, related_to=关联", "related_to") || "related_to"
          const token = localStorage.getItem("access_token") || ""
          fetch(`/api/v1/knowledge-points/${firstNode}/relations`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
            body: JSON.stringify({ target_id: nid, relation_type: type }),
          }).then(r => {
            if (r.ok) {
              const ed = (net as any).body.data.edges
              ed.add({ id: `${firstNode}-${nid}`, from: firstNode, to: nid, label: RELATION_LABELS[type] || type, arrows: "to" })
            }
          })
          const nds = (net as any).body.data.nodes
          nds.update({ id: firstNode!, borderWidth: 1, color: { background: "#3b82f6" } })
          firstNode = null
        }
        return
      }

      if (nid) {
        setSelectedId(nid)
      }
    })

    // Double-click empty → create node
    net.on("doubleClick", async (params: { nodes: string[] }) => {
      if (params.nodes.length === 0) {
        const name = prompt("新增知识点名称:")
        if (!name) return
        const subject = prompt("学科:", "通用") || "通用"
        const token = localStorage.getItem("access_token") || ""
        const r = await fetch("/api/v1/knowledge-points/", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ name, subject, description: "", difficulty: 1, is_key_point: false }),
        })
        if (r.ok) {
          const newKp = await r.json()
          const nds = (net as any).body.data.nodes
          nds.add({ id: newKp.id, label: name, color: { background: "#3b82f6" }, font: { color: "#e2e8f0" }, shape: "box" })
        }
      }
    })

    return () => { networkRef.current?.destroy(); networkRef.current = null }
  }, [data])

  if (isLoading) return <Card className="w-full h-[600px]"><Skeleton className="w-full h-full" /></Card>
  if (error) return <Card className="w-full h-[600px] flex items-center justify-center text-destructive">加载图谱失败: {String(error)}</Card>
  if (!data?.nodes || data.nodes.length === 0)
    return <Card className="w-full h-[600px] flex items-center justify-center text-muted-foreground">暂无知识点，请先上传文档生成知识图谱</Card>

  return (
    <div className="flex gap-4">
      <Card className="flex-1 h-[600px] overflow-hidden"><div ref={containerRef} className="w-full h-full" /></Card>
      {detail && (
        <Card className="w-72 h-[600px] overflow-y-auto p-4 shrink-0">
          <div className="space-y-3">
            <div>
              <h3 className="font-bold text-lg">{detail.name}</h3>
              <Badge variant="secondary" className="mt-1">{detail.subject}</Badge>
            </div>
            {detail.description && (
              <div>
                <Label className="text-xs text-muted-foreground">描述</Label>
                <p className="text-sm mt-1">{detail.description}</p>
              </div>
            )}
            {detail.relations.length > 0 && (
              <div>
                <Label className="text-xs text-muted-foreground">关联关系 ({detail.relations.length})</Label>
                <div className="space-y-1 mt-1">
                  {detail.relations.map((r, i) => {
                    const isSource = r.source_id === selectedId
                    const label = RELATION_LABELS[r.relation_type] || r.relation_type
                    return (
                      <div key={i} className="text-xs p-2 bg-muted/50 rounded flex items-center gap-1">
                        <Badge variant="outline" className="text-[10px]">{label}</Badge>
                        <span className="text-muted-foreground">{isSource ? "→" : "←"}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
            <Button size="sm" variant="outline" className="w-full" onClick={() => setSelectedId(null)}>
              关闭详情
            </Button>
          </div>
        </Card>
      )}
    </div>
  )
}

function TableView({ onViewGraph }: { onViewGraph: (id: string) => void }) {
  const { data: result } = useSuspenseQuery(getKPsQueryOptions())
  if (result.data.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
        <GitGraph className="h-8 w-8 mb-4" />
        <p className="text-lg font-semibold">暂无知识点</p>
        <p>上传文档后点击「生成知识图谱」自动创建</p>
      </div>
    )
  }
  return <DataTable columns={createColumns(onViewGraph)} data={result.data} />
}

function KnowledgeGraph() {
  const [activeTab, setActiveTab] = useState("graph")

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">知识图谱</h1>
          <p className="text-muted-foreground">可视化知识点关系网络</p>
        </div>
        <div className="flex gap-2">
          <AddKnowledgePoint />
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="graph"><GitGraph className="mr-2 h-4 w-4" />图谱视图</TabsTrigger>
          <TabsTrigger value="table"><Table2 className="mr-2 h-4 w-4" />列表视图</TabsTrigger>
        </TabsList>
        <TabsContent value="graph" className="mt-4"><FullGraphView /></TabsContent>
        <TabsContent value="table" className="mt-4">
          <Suspense fallback={<PendingKnowledgePoints />}>
            <TableView onViewGraph={() => {}} />
          </Suspense>
        </TabsContent>
      </Tabs>
    </div>
  )
}

export default KnowledgeGraph
