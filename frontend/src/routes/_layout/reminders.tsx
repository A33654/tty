import { createFileRoute, useNavigate } from "@tanstack/react-router"
import { Bell, Plus, Trash2, Check, Clock, Calendar, Loader2, X, AlertCircle } from "lucide-react"
import { useEffect, useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog, DialogClose, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import useCustomToast from "@/hooks/useCustomToast"

export const Route = createFileRoute("/_layout/reminders")({
  component: Reminders,
  head: () => ({ meta: [{ title: "课程提醒" }] }),
})

const DAYS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
const TIME_SLOTS = ["08:00", "08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30", "18:00", "19:00", "20:00"]

function Reminders() {
  const navigate = useNavigate()
  const { showSuccessToast } = useCustomToast()
  const [today, setToday] = useState<any>(null)
  const [schedules, setSchedules] = useState<any[]>([])
  const [tasks, setTasks] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const token = localStorage.getItem("access_token") || ""
  const h = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }

  const fetchAll = async () => {
    setLoading(true)
    try {
      const [t, s, ts] = await Promise.all([
        fetch("/api/v1/reminders/today", { headers: h }).then(r => r.json()),
        fetch("/api/v1/reminders/schedules", { headers: h }).then(r => r.json()),
        fetch("/api/v1/reminders/tasks", { headers: h }).then(r => r.json()),
      ])
      setToday(t); setSchedules(s.data || []); setTasks(ts.data || [])
    } catch { /* ignore */ }
    finally { setLoading(false) }
  }

  useEffect(() => { fetchAll() }, [])

  const api = async (url: string, method = "GET", body?: any) => {
    const opts: any = { method, headers: h }
    if (body) opts.body = JSON.stringify(body)
    return fetch(`/api/v1/reminders${url}`, opts)
  }

  const delSchedule = async (id: string) => {
    await api(`/schedules/${id}`, "DELETE"); fetchAll(); showSuccessToast("已删除")
  }

  const delTask = async (id: string) => {
    await api(`/tasks/${id}`, "DELETE"); fetchAll()
  }

  const toggleTask = async (id: string) => {
    await api(`/tasks/${id}/toggle`, "PUT"); fetchAll()
  }

  // Group schedules by day
  const weekGrid: Record<number, any[]> = {}
  for (let i = 0; i < 7; i++) weekGrid[i] = []
  schedules.forEach(s => { if (weekGrid[s.day_of_week]) weekGrid[s.day_of_week].push(s) })
  Object.values(weekGrid).forEach(arr => arr.sort((a, b) => a.start_time.localeCompare(b.start_time)))

  if (loading) return <div className="flex items-center justify-center py-20"><Loader2 className="h-10 w-10 animate-spin text-primary" /></div>

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Bell className="h-6 w-6" />课程提醒</h1>
          <p className="text-muted-foreground">{today?.day_name || ""} · 本周课程与待办任务</p>
        </div>
        <div className="flex gap-2">
          <AddScheduleDialog onDone={fetchAll} />
          <AddTaskDialog onDone={fetchAll} />
        </div>
      </div>

      {/* 今日提醒卡片 */}
      {today && ((today.today_schedule?.length || 0) > 0 || (today.upcoming_tasks?.length || 0) > 0) && (
        <Card className="border-primary/30 bg-primary/5">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-primary" />今日 {today.day_name} 提醒
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid md:grid-cols-2 gap-4">
              {(today.today_schedule?.length || 0) > 0 && (
                <div>
                  <Label className="text-xs text-muted-foreground mb-2 block">今日课程</Label>
                  {today.today_schedule.map((s: any) => (
                    <div key={s.id} className="flex items-center gap-2 py-1.5 px-2 bg-background rounded mb-1">
                      <Clock className="h-4 w-4 text-primary shrink-0" />
                      <span className="font-medium text-sm">{s.start_time}-{s.end_time}</span>
                      <span className="text-sm cursor-pointer hover:text-pink-500 hover:underline transition-colors" onClick={() => navigate({ to: "/curriculum", search: { subject: s.subject } })}>{s.subject}</span>
                      {s.classroom && <Badge variant="outline" className="text-xs">{s.classroom}</Badge>}
                    </div>
                  ))}
                </div>
              )}
              {(today.upcoming_tasks?.length || 0) > 0 && (
                <div>
                  <Label className="text-xs text-muted-foreground mb-2 block">待办任务</Label>
                  {today.upcoming_tasks.map((t: any) => (
                    <div key={t.id} className="flex items-center gap-2 py-1.5 px-2 bg-background rounded mb-1">
                      <Calendar className="h-4 w-4 text-orange-500 shrink-0" />
                      <span className="text-sm">{t.title}</span>
                      {t.due_date && <Badge variant="secondary" className="text-xs ml-auto">截止 {t.due_date}</Badge>}
                      {t.priority === "high" && <Badge className="text-xs bg-red-500">高</Badge>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="calendar">
        <TabsList>
          <TabsTrigger value="calendar"><Calendar className="mr-2 h-4 w-4" />周视图</TabsTrigger>
          <TabsTrigger value="tasks"><AlertCircle className="mr-2 h-4 w-4" />学习任务</TabsTrigger>
        </TabsList>

        {/* 日历周视图 */}
        <TabsContent value="calendar" className="mt-4">
          <div className="grid grid-cols-7 gap-2">
            {DAYS.map((day, idx) => (
              <div key={day} className={`rounded-lg border ${today && idx === (new Date().getDay() + 6) % 7 ? "border-primary bg-primary/5" : ""}`}>
                <div className={`p-2 text-center font-semibold text-sm rounded-t-lg ${today && idx === (new Date().getDay() + 6) % 7 ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                  {day}
                </div>
                <div className="p-2 space-y-1 min-h-[200px]">
                  {weekGrid[idx].length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4">空</p>
                  ) : (
                    weekGrid[idx].map(s => (
                      <div key={s.id} className="text-xs p-1.5 bg-primary/10 rounded flex justify-between items-center group">
                        <div>
                          <div className="font-medium cursor-pointer hover:text-pink-500 hover:underline transition-colors" onClick={() => navigate({ to: "/curriculum", search: { subject: s.subject } })}>{s.subject}</div>
                          <div className="text-muted-foreground">{s.start_time}-{s.end_time}</div>
                          {s.classroom && <div className="text-muted-foreground">📌 {s.classroom}</div>}
                        </div>
                        <button onClick={() => delSchedule(s.id)} className="opacity-0 group-hover:opacity-100 transition-opacity">
                          <X className="h-3 w-3 text-destructive" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        </TabsContent>

        {/* 任务列表 */}
        <TabsContent value="tasks" className="mt-4">
          <div className="space-y-2">
            {tasks.map(t => (
              <Card key={t.id} className={t.completed ? "opacity-50" : t.priority === "high" ? "border-red-300" : ""}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Button size="sm" variant="ghost" onClick={() => toggleTask(t.id)} className="shrink-0">
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${t.completed ? "bg-green-500 border-green-500" : "border-muted-foreground"}`}>
                        {t.completed && <Check className="h-3 w-3 text-white" />}
                      </div>
                    </Button>
                    <div>
                      <div className="font-medium flex items-center gap-2">
                        <span className={t.completed ? "line-through" : ""}>{t.title}</span>
                        {t.priority === "high" && <Badge className="text-xs bg-red-500">高优先级</Badge>}
                      </div>
                      {t.description && <p className="text-sm text-muted-foreground">{t.description}</p>}
                      <div className="flex gap-2 mt-1">
                        {t.due_date && <Badge variant="outline" className="text-xs">📅 截止 {t.due_date}</Badge>}
                        <span className="text-xs text-muted-foreground">{t.created_at ? new Date(t.created_at).toLocaleDateString("zh-CN") : ""}</span>
                      </div>
                    </div>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => delTask(t.id)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                </CardContent>
              </Card>
            ))}
            {tasks.length === 0 && <p className="text-muted-foreground text-center py-12">暂无任务，点击右上角「添加任务」</p>}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

// ==================== 添加课程对话框 ====================

function AddScheduleDialog({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [day, setDay] = useState("1")
  const [start, setStart] = useState("08:00")
  const [end, setEnd] = useState("09:40")
  const [subject, setSubject] = useState("")
  const [room, setRoom] = useState("")
  const { showSuccessToast } = useCustomToast()

  const token = localStorage.getItem("access_token") || ""

  const submit = async () => {
    if (!subject.trim()) return
    const r = await fetch("/api/v1/reminders/schedules", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ day_of_week: parseInt(day), start_time: start, end_time: end, subject, classroom: room }),
    })
    if (r.ok) { showSuccessToast("课程已添加"); setOpen(false); onDone(); setSubject(""); setRoom("") }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline"><Plus className="mr-1 h-4 w-4" />添加课程</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>添加课程</DialogTitle><DialogDescription>填写课程信息添加到周课表</DialogDescription></DialogHeader>
        <div className="grid gap-3 py-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>星期</Label>
              <select value={day} onChange={e => setDay(e.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                {DAYS.map((d, i) => <option key={i} value={i}>{d}</option>)}
              </select>
            </div>
            <div>
              <Label>课程名称 *</Label>
              <Input value={subject} onChange={e => setSubject(e.target.value)} placeholder="如：高等数学" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>开始时间</Label>
              <select value={start} onChange={e => setStart(e.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <Label>结束时间</Label>
              <select value={end} onChange={e => setEnd(e.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                {TIME_SLOTS.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>
          <div>
            <Label>教室（可选）</Label>
            <Input value={room} onChange={e => setRoom(e.target.value)} placeholder="如：教学楼A301" />
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
          <Button onClick={submit} disabled={!subject.trim()}>保存</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ==================== 添加任务对话框 ====================

function AddTaskDialog({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [desc, setDesc] = useState("")
  const [due, setDue] = useState("")
  const [priority, setPriority] = useState("normal")
  const { showSuccessToast } = useCustomToast()

  const token = localStorage.getItem("access_token") || ""

  const submit = async () => {
    if (!title.trim()) return
    const r = await fetch("/api/v1/reminders/tasks", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ title, description: desc, due_date: due, priority }),
    })
    if (r.ok) { showSuccessToast("任务已添加"); setOpen(false); onDone(); setTitle(""); setDesc(""); setDue("") }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus className="mr-1 h-4 w-4" />添加任务</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>添加学习任务</DialogTitle><DialogDescription>创建新的教学任务或提醒</DialogDescription></DialogHeader>
        <div className="grid gap-3 py-3">
          <div>
            <Label>任务标题 *</Label>
            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="如：批改期中试卷" />
          </div>
          <div>
            <Label>描述</Label>
            <Input value={desc} onChange={e => setDesc(e.target.value)} placeholder="详细说明（可选）" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>截止日期</Label>
              <Input type="date" value={due} onChange={e => setDue(e.target.value)} />
            </div>
            <div>
              <Label>优先级</Label>
              <select value={priority} onChange={e => setPriority(e.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                <option value="normal">普通</option>
                <option value="high">高优先级</option>
                <option value="low">低优先级</option>
              </select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild><Button variant="outline">取消</Button></DialogClose>
          <Button onClick={submit} disabled={!title.trim()}>保存</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default Reminders
