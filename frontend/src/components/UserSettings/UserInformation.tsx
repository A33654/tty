import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { UsersService, type UserUpdateMe } from "@/client"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Form, FormControl, FormField, FormItem, FormLabel, FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { LoadingButton } from "@/components/ui/loading-button"
import useAuth from "@/hooks/useAuth"
import useCustomToast from "@/hooks/useCustomToast"
import { cn } from "@/lib/utils"
import { handleError } from "@/utils"

const formSchema = z.object({
  full_name: z.string().max(30).optional(),
  email: z.email({ message: "无效邮箱" }),
  nickname: z.string().max(50).optional(),
  subject: z.string().max(200).optional(),
  grade_level: z.string().max(100).optional(),
  school: z.string().max(200).optional(),
  bio: z.string().max(200).optional(),
  phone: z.string().max(20).optional(),
  avatar_url: z.string().max(500).optional(),
})

type FormData = z.infer<typeof formSchema>

const UserInformation = () => {
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()
  const [editMode, setEditMode] = useState(false)
  const { user: currentUser } = useAuth()

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    mode: "onBlur",
    criteriaMode: "all",
    defaultValues: {
      full_name: currentUser?.full_name ?? undefined,
      email: currentUser?.email,
      nickname: (currentUser as any)?.nickname ?? undefined,
      subject: (currentUser as any)?.subject ?? undefined,
      grade_level: (currentUser as any)?.grade_level ?? undefined,
      school: (currentUser as any)?.school ?? undefined,
      bio: (currentUser as any)?.bio ?? undefined,
      phone: (currentUser as any)?.phone ?? undefined,
      avatar_url: (currentUser as any)?.avatar_url ?? undefined,
    },
  })

  const toggleEditMode = () => { setEditMode(!editMode) }

  const mutation = useMutation({
    mutationFn: (data: UserUpdateMe) => UsersService.updateUserMe({ requestBody: data }),
    onSuccess: () => { showSuccessToast("资料已更新"); toggleEditMode() },
    onError: handleError.bind(showErrorToast),
    onSettled: () => { queryClient.invalidateQueries() },
  })

  const onSubmit = (data: FormData) => {
    const updateData: UserUpdateMe = {}
    if (data.full_name !== currentUser?.full_name) updateData.full_name = data.full_name
    if (data.email !== currentUser?.email) updateData.email = data.email
    if (data.nickname !== ((currentUser as any)?.nickname ?? "")) (updateData as any).nickname = data.nickname
    if (data.bio !== ((currentUser as any)?.bio ?? "")) (updateData as any).bio = data.bio
    if (data.phone !== ((currentUser as any)?.phone ?? "")) (updateData as any).phone = data.phone
    if (data.avatar_url !== ((currentUser as any)?.avatar_url ?? "")) (updateData as any).avatar_url = data.avatar_url
    if (data.subject !== ((currentUser as any)?.subject ?? "")) (updateData as any).subject = data.subject
    if (data.grade_level !== ((currentUser as any)?.grade_level ?? "")) (updateData as any).grade_level = data.grade_level
    if (data.school !== ((currentUser as any)?.school ?? "")) (updateData as any).school = data.school
    mutation.mutate(updateData)
  }

  const onCancel = () => { form.reset(); toggleEditMode() }

  const initials = ((currentUser as any)?.nickname || currentUser?.full_name || currentUser?.email || "U").slice(0, 2).toUpperCase()

  const fields = [
    { name: "avatar_url" as const, label: "头像URL", placeholder: "https://..." },
    { name: "nickname" as const, label: "昵称", placeholder: "你的昵称" },
    { name: "full_name" as const, label: "姓名", placeholder: "真实姓名" },
    { name: "email" as const, label: "邮箱", placeholder: "email@example.com" },
    { name: "phone" as const, label: "电话", placeholder: "手机号码" },
    { name: "school" as const, label: "学校", placeholder: "所在学校" },
    { name: "subject" as const, label: "任教科目", placeholder: "如：数学" },
    { name: "grade_level" as const, label: "任教年级", placeholder: "如：八年级" },
    { name: "bio" as const, label: "个人简介", placeholder: "介绍一下自己..." },
  ]

  return (
    <div className="max-w-lg">
      {/* 头像区 */}
      <div className="flex items-center gap-4 py-4 mb-4 border-b">
        <Avatar className="h-16 w-16">
          {(currentUser as any)?.avatar_url ? (
            <img src={(currentUser as any).avatar_url} alt="" className="object-cover" />
          ) : (
            <AvatarFallback className="text-xl bg-primary text-primary-foreground">{initials}</AvatarFallback>
          )}
        </Avatar>
        <div>
          <h3 className="text-lg font-semibold">{(currentUser as any)?.nickname || currentUser?.full_name || "用户"}</h3>
          <p className="text-sm text-muted-foreground">{currentUser?.email}</p>
          <div className="flex flex-wrap gap-1 mt-1">
            {(currentUser as any)?.subject && <Badge variant="secondary" className="text-xs">{(currentUser as any).subject}</Badge>}
            {(currentUser as any)?.grade_level && <Badge variant="secondary" className="text-xs">{(currentUser as any).grade_level}</Badge>}
            {(currentUser as any)?.school && <Badge variant="outline" className="text-xs">{(currentUser as any).school}</Badge>}
            {currentUser?.is_superuser && <Badge variant="secondary">管理员</Badge>}
          </div>
          <p className="text-xs text-muted-foreground mt-1">ID: {currentUser?.id}</p>
        </div>
      </div>

      <h3 className="text-lg font-semibold pb-4">个人资料</h3>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
          {fields.map(({ name, label, placeholder }) => (
            <FormField
              key={name}
              control={form.control}
              name={name}
              render={({ field }) =>
                editMode ? (
                  <FormItem>
                    <FormLabel>{label}</FormLabel>
                    <FormControl>
                      <Input type="text" placeholder={placeholder} {...field} value={field.value || ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                ) : (
                  <FormItem key={name}>
                    <FormLabel>{label}</FormLabel>
                    <p className={cn("py-2 truncate max-w-sm", !field.value && "text-muted-foreground")}>
                      {field.value || "未设置"}
                    </p>
                  </FormItem>
                )
              }
            />
          ))}

          <div className="flex gap-3">
            {editMode ? (
              <>
                <LoadingButton type="submit" loading={mutation.isPending} disabled={!form.formState.isDirty}>保存</LoadingButton>
                <Button type="button" variant="outline" onClick={onCancel} disabled={mutation.isPending}>取消</Button>
              </>
            ) : (
              <Button type="button" onClick={toggleEditMode}>编辑</Button>
            )}
          </div>
        </form>
      </Form>
    </div>
  )
}

export default UserInformation
