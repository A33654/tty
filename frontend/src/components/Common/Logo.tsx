import { Link } from "@tanstack/react-router"
import { BookOpen } from "lucide-react"
import { cn } from "@/lib/utils"

interface LogoProps {
  variant?: "full" | "icon" | "responsive"
  className?: string
  asLink?: boolean
}

export function Logo({ variant = "full", className, asLink = true }: LogoProps) {
  const content = (
    <div className="flex items-center gap-2">
      <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-gradient-to-br from-pink-400 to-pink-300 text-white">
        <BookOpen className="h-5 w-5" />
      </div>
      <span className={cn(
        "font-bold text-lg bg-gradient-to-r from-pink-500 to-pink-400 bg-clip-text text-transparent",
        variant === "responsive" && "group-data-[collapsible=icon]:hidden",
        variant === "icon" && "hidden",
        className
      )}>
        教师备课系统
      </span>
    </div>
  )

  if (!asLink) return content
  return <Link to="/">{content}</Link>
}
