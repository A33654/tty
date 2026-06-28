import { useQuery } from "@tanstack/react-query"
import { Check, ChevronsUpDown, Search } from "lucide-react"
import { useRef, useState, useEffect } from "react"

import { KnowledgePointsService } from "@/client"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"

interface KnowledgePointSelectorProps {
  selectedIds: string[]
  onChange: (ids: string[]) => void
}

const KnowledgePointSelector = ({
  selectedIds,
  onChange,
}: KnowledgePointSelectorProps) => {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState("")
  const containerRef = useRef<HTMLDivElement>(null)

  // 点击外部关闭
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside)
    }
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [open])

  const { data, isLoading } = useQuery({
    queryFn: () =>
      KnowledgePointsService.readKnowledgePoints({ limit: 200 }),
    queryKey: ["knowledge-points"],
  })

  const knowledgePoints = data?.data ?? []

  const filtered = search
    ? knowledgePoints.filter(
        (kp) =>
          kp.name.includes(search) || kp.subject.includes(search)
      )
    : knowledgePoints

  const toggleKnowledgePoint = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((sid) => sid !== id))
    } else {
      onChange([...selectedIds, id])
    }
  }

  const selectedKnowledgePoints = knowledgePoints.filter((kp) =>
    selectedIds.includes(kp.id)
  )

  return (
    <div className="space-y-2" ref={containerRef}>
      <Label>关联知识点</Label>

      <Button
        type="button"
        variant="outline"
        role="combobox"
        className="w-full justify-between"
        onClick={() => setOpen(!open)}
      >
        {selectedIds.length > 0
          ? `已选择 ${selectedIds.length} 个知识点`
          : "选择知识点..."}
        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
      </Button>

      {open && (
        <div className="relative">
          <div className="absolute z-50 w-full rounded-md border bg-popover shadow-md">
            <div className="flex items-center border-b px-3 py-2">
              <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
              <Input
                placeholder="搜索知识点..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="border-0 p-0 shadow-none focus-visible:ring-0 h-8"
                autoFocus
              />
            </div>
            <div className="max-h-64 overflow-y-auto">
              {isLoading ? (
                <div className="p-4 space-y-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} className="h-8 w-full" />
                  ))}
                </div>
              ) : filtered.length === 0 ? (
                <div className="p-4 text-center text-sm text-muted-foreground">
                  没有找到知识点
                </div>
              ) : (
                <div className="p-1">
                  {filtered.map((kp) => (
                    <div
                      key={kp.id}
                      className="flex items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-accent cursor-pointer"
                      onClick={() => toggleKnowledgePoint(kp.id)}
                    >
                      <Checkbox
                        checked={selectedIds.includes(kp.id)}
                        className="pointer-events-none"
                      />
                      <div className="flex-1">
                        <span className="text-sm font-medium">{kp.name}</span>
                        <span className="ml-2 text-xs text-muted-foreground">
                          {kp.subject}
                          {kp.grade_level ? ` · ${kp.grade_level}` : ""}
                        </span>
                      </div>
                      {selectedIds.includes(kp.id) && (
                        <Check className="h-4 w-4 text-primary" />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {selectedKnowledgePoints.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {selectedKnowledgePoints.map((kp) => (
            <Badge
              key={kp.id}
              variant="secondary"
              className="cursor-pointer"
              onClick={() => toggleKnowledgePoint(kp.id)}
            >
              {kp.name} ×
            </Badge>
          ))}
        </div>
      )}
    </div>
  )
}

export default KnowledgePointSelector
