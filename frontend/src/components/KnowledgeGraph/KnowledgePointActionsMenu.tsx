import { useMutation, useQueryClient } from "@tanstack/react-query"
import { EllipsisVertical, FileText, GitGraph } from "lucide-react"
import { useState } from "react"

import { KnowledgePointsService, LessonPlansService } from "@/client"
import type { KnowledgePointPublic } from "@/client"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { LoadingButton } from "@/components/ui/loading-button"
import useCustomToast from "@/hooks/useCustomToast"
import { handleError } from "@/utils"
import DeleteKnowledgePoint from "./DeleteKnowledgePoint"
import EditKnowledgePoint from "./EditKnowledgePoint"

interface KnowledgePointActionsMenuProps {
  knowledgePoint: KnowledgePointPublic
  onViewGraph?: (id: string) => void
}

export const KnowledgePointActionsMenu = ({
  knowledgePoint,
  onViewGraph,
}: KnowledgePointActionsMenuProps) => {
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()

  // 一键生成教案
  const generateMutation = useMutation({
    mutationFn: () =>
      KnowledgePointsService.generateLessonPlanSkeleton({
        id: knowledgePoint.id,
      }),
    onSuccess: async (skeleton) => {
      // 用骨架数据直接创建教案
      try {
        await LessonPlansService.createLessonPlan({
          requestBody: skeleton,
        })
        showSuccessToast(`已基于"${knowledgePoint.name}"生成教案`)
        setOpen(false)
        queryClient.invalidateQueries({ queryKey: ["lesson-plans"] })
      } catch {
        showErrorToast("教案生成失败")
      }
    },
    onError: handleError.bind(showErrorToast),
  })

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon">
          <EllipsisVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onSelect={(e) => e.preventDefault()}
          onClick={() => {
            generateMutation.mutate()
          }}
          disabled={generateMutation.isPending}
        >
          {generateMutation.isPending ? (
            <LoadingButton
              loading
              variant="ghost"
              size="icon"
              className="h-4 w-4 mr-2 p-0"
            />
          ) : (
            <FileText />
          )}
          生成教案骨架
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={(e) => e.preventDefault()}
          onClick={() => {
            onViewGraph?.(knowledgePoint.id)
            setOpen(false)
          }}
        >
          <GitGraph />
          查看知识图谱
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <EditKnowledgePoint
          knowledgePoint={knowledgePoint}
          onSuccess={() => setOpen(false)}
        />
        <DeleteKnowledgePoint
          id={knowledgePoint.id}
          onSuccess={() => setOpen(false)}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
