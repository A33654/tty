import { useQuery } from "@tanstack/react-query"
import { useEffect, useRef } from "react"
import { Network, type Node, type Edge } from "vis-network"
import { DataSet } from "vis-data"

import { KnowledgePointsService } from "@/client"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

const RELATION_LABELS: Record<string, string> = {
  prerequisite: "前置",
  contains: "包含",
  related_to: "关联",
}

const RELATION_COLORS: Record<string, { color: string; dashes: boolean }> = {
  prerequisite: { color: "#f59e0b", dashes: false },
  contains: { color: "#3b82f6", dashes: true },
  related_to: { color: "#10b981", dashes: true },
}

interface GraphCanvasProps {
  centerNodeId?: string
  onNodeClick?: (nodeId: string) => void
}

const GraphCanvas = ({ centerNodeId, onNodeClick }: GraphCanvasProps) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const networkRef = useRef<Network | null>(null)

  const { data, isLoading } = useQuery({
    queryFn: () =>
      KnowledgePointsService.getKnowledgeSubgraph({
        id: centerNodeId || "",
        depth: centerNodeId ? 2 : 1,
      }),
    queryKey: ["subgraph", centerNodeId],
    enabled: !!centerNodeId,
  })

  useEffect(() => {
    if (!containerRef.current || !data || isLoading) return

    const visNodes: Node[] = (data.nodes || []).map((node: Record<string, unknown>) => ({
      id: node.id as string,
      label: node.name as string,
      title: `<b>${node.name}</b><br/>${node.subject || ""} · ${node.grade_level || "未知学段"}<br/>${(node.description as string) || ""}`,
      color: {
        background: node.id === centerNodeId ? "#3b82f6" : "#64748b",
        border: node.id === centerNodeId ? "#1d4ed8" : "#475569",
        hover: {
          background: node.id === centerNodeId ? "#60a5fa" : "#94a3b8",
          border: node.id === centerNodeId ? "#3b82f6" : "#64748b",
        },
      },
      font: {
        color: "#e2e8f0",
        size: node.id === centerNodeId ? 16 : 14,
      },
      borderWidth: node.id === centerNodeId ? 3 : 1,
      shape: "box",
      margin: { top: 10, right: 10, bottom: 10, left: 10 },
    }))

    const visEdges: Edge[] = (data.edges || []).map((edge) => ({
      id: `${edge.source_id}-${edge.target_id}-${edge.relation_type}`,
      from: edge.source_id,
      to: edge.target_id,
      label: RELATION_LABELS[edge.relation_type] || edge.relation_type,
      arrows: "to",
      color: RELATION_COLORS[edge.relation_type] || { color: "#94a3b8", dashes: false },
      font: {
        size: 10,
        color: "#94a3b8",
        background: "#1e293b",
      },
    }))

    const nodeDataSet = new DataSet<Node, "id">(visNodes)
    const edgeDataSet = new DataSet<Edge, "id">(visEdges)

    const options = {
      layout: {
        hierarchical: {
          enabled: true,
          direction: "LR" as const,
          sortMethod: "directed" as const,
          nodeSpacing: 180,
          levelSeparation: 250,
        },
      },
      physics: {
        enabled: true,
        hierarchicalRepulsion: {
          nodeDistance: 200,
        },
        solver: "hierarchicalRepulsion" as const,
      },
      interaction: {
        hover: true,
        tooltipDelay: 200,
      },
      edges: {
        smooth: {
          enabled: true,
          type: "cubicBezier" as const,
          roundness: 0.5,
        },
      },
    }

    if (networkRef.current) {
      networkRef.current.destroy()
    }

    const network = new Network(containerRef.current, { nodes: nodeDataSet, edges: edgeDataSet }, options)
    networkRef.current = network

    network.on("click", (params) => {
      if (params.nodes.length > 0 && onNodeClick) {
        onNodeClick(params.nodes[0] as string)
      }
    })

    return () => {
      if (networkRef.current) {
        networkRef.current.destroy()
        networkRef.current = null
      }
    }
  }, [data, isLoading, centerNodeId, onNodeClick])

  if (isLoading) {
    return (
      <Card className="w-full h-[600px] flex items-center justify-center">
        <Skeleton className="w-full h-full" />
      </Card>
    )
  }

  if (!centerNodeId) {
    return (
      <Card className="w-full h-[600px] flex items-center justify-center">
        <div className="text-center text-muted-foreground">
          <p className="text-lg font-semibold mb-2">知识图谱可视化</p>
          <p>请先在表格中选择一个知识点作为中心节点</p>
        </div>
      </Card>
    )
  }

  return (
    <Card className="w-full h-[600px] overflow-hidden">
      <div ref={containerRef} className="w-full h-full" />
    </Card>
  )
}

export default GraphCanvas
