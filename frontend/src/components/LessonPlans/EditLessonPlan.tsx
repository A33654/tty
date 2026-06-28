import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Pencil } from "lucide-react"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { type LessonPlanPublic, LessonPlansService } from "@/client"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { LoadingButton } from "@/components/ui/loading-button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
// 使用原生 textarea，项目无独立的 Textarea 组件
import useCustomToast from "@/hooks/useCustomToast"
import { handleError } from "@/utils"
import KnowledgePointSelector from "./KnowledgePointSelector"

const formSchema = z.object({
  title: z.string().min(1, { message: "教案标题不能为空" }),
  subject: z.string().min(1, { message: "学科不能为空" }),
  grade_level: z.enum(["小学", "初中", "高中"]).optional(),
  teaching_objectives: z.string().optional(),
  teaching_process: z.string().optional(),
})

type FormData = z.infer<typeof formSchema>

interface EditLessonPlanProps {
  lessonPlan: LessonPlanPublic
  onSuccess: () => void
}

const EditLessonPlan = ({ lessonPlan, onSuccess }: EditLessonPlanProps) => {
  const [isOpen, setIsOpen] = useState(false)
  const [selectedKpIds, setSelectedKpIds] = useState<string[]>(
    lessonPlan.knowledge_points?.map((kp) => kp.id) ?? []
  )
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    mode: "onBlur",
    criteriaMode: "all",
    defaultValues: {
      title: lessonPlan.title,
      subject: lessonPlan.subject,
      grade_level: lessonPlan.grade_level ?? undefined,
      teaching_objectives: lessonPlan.teaching_objectives ?? "",
      teaching_process: lessonPlan.teaching_process ?? "",
    },
  })

  const mutation = useMutation({
    mutationFn: (data: FormData) =>
      LessonPlansService.updateLessonPlan({
        id: lessonPlan.id,
        requestBody: {
          ...data,
          knowledge_point_ids: selectedKpIds,
        },
      }),
    onSuccess: () => {
      showSuccessToast("教案更新成功")
      setIsOpen(false)
      onSuccess()
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["lesson-plans"] })
    },
  })

  const onSubmit = (data: FormData) => {
    mutation.mutate(data)
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenuItem
        onSelect={(e) => e.preventDefault()}
        onClick={() => setIsOpen(true)}
      >
        <Pencil />
        编辑教案
      </DropdownMenuItem>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>编辑教案</DialogTitle>
          <DialogDescription>修改教案信息和关联的知识点。</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="title"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        教案标题 <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input placeholder="例如：勾股定理教学方案" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="subject"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        学科 <span className="text-destructive">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input placeholder="例如：数学" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="grade_level"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>学段</FormLabel>
                    <FormControl>
                      <Select
                        value={field.value ?? ""}
                        onValueChange={(value) =>
                          field.onChange(value || undefined)
                        }
                      >
                        <SelectTrigger className="w-[200px]">
                          <SelectValue placeholder="选择学段（可选）" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="小学">小学</SelectItem>
                          <SelectItem value="初中">初中</SelectItem>
                          <SelectItem value="高中">高中</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <KnowledgePointSelector
                selectedIds={selectedKpIds}
                onChange={setSelectedKpIds}
              />

              <FormField
                control={form.control}
                name="teaching_objectives"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>教学目标</FormLabel>
                    <FormControl>
                      <textarea
                        placeholder="描述本节课的教学目标..."
                        className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="teaching_process"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>教学过程</FormLabel>
                    <FormControl>
                      <textarea
                        placeholder="描述教学过程和步骤..."
                        className="flex min-h-[120px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline" disabled={mutation.isPending}>
                  取消
                </Button>
              </DialogClose>
              <LoadingButton type="submit" loading={mutation.isPending}>
                保存
              </LoadingButton>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}

export default EditLessonPlan
