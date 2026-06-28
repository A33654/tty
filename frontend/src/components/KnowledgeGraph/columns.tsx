import type { ColumnDef } from "@tanstack/react-table"

import type { KnowledgePointPublic } from "@/client"
import { KnowledgePointActionsMenu } from "./KnowledgePointActionsMenu"

export function createColumns(onViewGraph?: (id: string) => void): ColumnDef<KnowledgePointPublic>[] {
  return [
    {
      accessorKey: "name",
      header: "名称",
      cell: ({ row }) => (
        <span className="font-medium">{row.original.name}</span>
      ),
    },
    {
      accessorKey: "subject",
      header: "学科",
    },
    {
      accessorKey: "grade_level",
      header: "学段",
      cell: ({ row }) => (
        <span>{row.original.grade_level || "未设置"}</span>
      ),
    },
    {
      accessorKey: "description",
      header: "描述",
      cell: ({ row }) => {
        const description = row.original.description
        return (
          <span className="max-w-xs truncate block text-muted-foreground">
            {description || "暂无描述"}
          </span>
        )
      },
    },
    {
      accessorKey: "created_at",
      header: "创建时间",
      cell: ({ row }) => (
        <span>
          {row.original.created_at
            ? new Date(row.original.created_at).toLocaleDateString("zh-CN")
            : "-"}
        </span>
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">操作</span>,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <KnowledgePointActionsMenu
            knowledgePoint={row.original}
            onViewGraph={onViewGraph}
          />
        </div>
      ),
    },
  ]
}
