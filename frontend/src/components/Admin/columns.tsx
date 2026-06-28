import type { ColumnDef } from "@tanstack/react-table"

import type { UserPublic } from "@/client"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { UserActionsMenu } from "./UserActionsMenu"

export type UserTableData = UserPublic & {
  isCurrentUser: boolean
}

export const columns: ColumnDef<UserTableData>[] = [
  {
    accessorKey: "full_name",
    header: "姓名",
    cell: ({ row }) => {
      const fullName = row.original.full_name
      const nickname = (row.original as any).nickname
      return (
        <div className="flex items-center gap-2">
          <span className={cn("font-medium", !fullName && "text-muted-foreground")}>
            {nickname || fullName || "未设置"}
          </span>
          {row.original.isCurrentUser && <Badge variant="outline" className="text-xs">我</Badge>}
        </div>
      )
    },
  },
  {
    accessorKey: "email",
    header: "邮箱",
    cell: ({ row }) => <span className="text-muted-foreground text-sm">{row.original.email}</span>,
  },
  {
    accessorKey: "subject",
    header: "任教科目",
    cell: ({ row }) => <span className="text-sm">{(row.original as any).subject || "-"}</span>,
  },
  {
    accessorKey: "school",
    header: "学校",
    cell: ({ row }) => <span className="text-sm text-muted-foreground">{(row.original as any).school || "-"}</span>,
  },
  {
    accessorKey: "is_superuser",
    header: "角色",
    cell: ({ row }) => (
      <Badge variant={row.original.is_superuser ? "default" : "secondary"}>
        {row.original.is_superuser ? "管理员" : "用户"}
      </Badge>
    ),
  },
  {
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) => (
      <div className="flex justify-end">
        <UserActionsMenu user={row.original} />
      </div>
    ),
  },
]
