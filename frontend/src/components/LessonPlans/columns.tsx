import type { ColumnDef } from "@tanstack/react-table"

import type { LessonPlanPublic } from "@/client"
import { Badge } from "@/components/ui/badge"
import { LessonPlanActionsMenu } from "./LessonPlanActionsMenu"

export const columns: ColumnDef<LessonPlanPublic>[] = [
  {
    accessorKey: "title",
    header: "标题",
    cell: ({ row }) => (
      <span className="font-medium">{row.original.title}</span>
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
    accessorKey: "knowledge_points",
    header: "关联知识点",
    cell: ({ row }) => {
      const kps = row.original.knowledge_points
      if (!kps || kps.length === 0) {
        return <span className="text-muted-foreground italic">未关联</span>
      }
      return (
        <div className="flex flex-wrap gap-1">
          {kps.slice(0, 3).map((kp) => (
            <Badge key={kp.id} variant="outline" className="text-xs">
              {kp.name}
            </Badge>
          ))}
          {kps.length > 3 && (
            <Badge variant="outline" className="text-xs">
              +{kps.length - 3}
            </Badge>
          )}
        </div>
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
        <LessonPlanActionsMenu lessonPlan={row.original} />
      </div>
    ),
  },
]
