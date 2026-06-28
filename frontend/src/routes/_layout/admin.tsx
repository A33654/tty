import { useSuspenseQuery } from "@tanstack/react-query"
import { createFileRoute, redirect } from "@tanstack/react-router"
import { Suspense } from "react"
import { Mail, Phone, BookOpen, MapPin, Shield, UserCircle, GraduationCap } from "lucide-react"

import { UsersService } from "@/client"
import AddUser from "@/components/Admin/AddUser"
import { UserActionsMenu } from "@/components/Admin/UserActionsMenu"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import useAuth from "@/hooks/useAuth"
import { getInitials } from "@/utils"

function getUsersQueryOptions() {
  return { queryFn: () => UsersService.readUsers({ skip: 0, limit: 100 }), queryKey: ["users"] }
}

export const Route = createFileRoute("/_layout/admin")({
  component: Admin,
  beforeLoad: async () => {
    const user = await UsersService.readUserMe()
    if (!user.is_superuser) throw redirect({ to: "/" })
  },
  head: () => ({ meta: [{ title: "用户管理 - 教师备课系统" }] }),
})

function UsersList() {
  const { user: currentUser } = useAuth()
  const { data: users } = useSuspenseQuery(getUsersQueryOptions())

  return (
    <div className="grid gap-4 sm:grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {users.data.map((u: any) => {
        const isMe = currentUser?.id === u.id
        const displayName = u.nickname || u.full_name || "未设置"
        const initials = getInitials(displayName)

        return (
          <Card key={u.id} className={`hover:shadow-md transition-shadow ${isMe ? "ring-2 ring-pink-300" : ""}`}>
            <CardContent className="p-4">
              {/* Avatar + Name + Role */}
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar className="size-12 shrink-0">
                    {u.avatar_url ? (
                      <AvatarImage src={u.avatar_url} alt={displayName} />
                    ) : (
                      <AvatarFallback className="bg-pink-400 text-white text-lg">{initials}</AvatarFallback>
                    )}
                  </Avatar>
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate">{displayName}</p>
                    <div className="flex items-center gap-1 mt-0.5">
                      <Badge variant={u.is_superuser ? "default" : "secondary"} className="text-xs">
                        {u.is_superuser ? "管理员" : "用户"}
                      </Badge>
                      {isMe && <Badge variant="outline" className="text-xs">我</Badge>}
                    </div>
                  </div>
                </div>
                <UserActionsMenu user={u} />
              </div>

              {/* Info rows */}
              <div className="space-y-1.5 text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate text-xs">{u.email}</span>
                </div>
                {u.phone && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Phone className="h-3.5 w-3.5 shrink-0" />
                    <span className="text-xs">{u.phone}</span>
                  </div>
                )}
                {u.subject && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <BookOpen className="h-3.5 w-3.5 shrink-0" />
                    <span className="text-xs">{u.subject}</span>
                  </div>
                )}
                {u.grade_level && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                    <span className="text-xs">{u.grade_level}</span>
                  </div>
                )}
                {u.school && (
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span className="text-xs truncate">{u.school}</span>
                  </div>
                )}
                {u.bio && (
                  <div className="flex items-start gap-2 text-muted-foreground mt-1 pt-1 border-t">
                    <UserCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <p className="text-xs line-clamp-2">{u.bio}</p>
                  </div>
                )}
              </div>

              {/* Status */}
              <div className="flex items-center gap-2 mt-3 pt-2 border-t">
                <div className={`w-2 h-2 rounded-full ${u.is_active ? "bg-green-500" : "bg-gray-300"}`} />
                <span className="text-xs text-muted-foreground">{u.is_active ? "活跃" : "禁用"}</span>
                {u.is_superuser && <Shield className="h-3 w-3 text-pink-500 ml-auto" />}
              </div>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

function Admin() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">用户管理</h1>
          <p className="text-muted-foreground text-sm">管理教师账户与权限</p>
        </div>
        <AddUser />
      </div>
      <Suspense fallback={<div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">{Array.from({length:6}).map((_,i)=><Skeleton key={i} className="h-48"/>)}</div>}>
        <UsersList />
      </Suspense>
    </div>
  )
}

export default Admin
