import { useEditor, EditorContent } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"
import Placeholder from "@tiptap/extension-placeholder"
import { Table } from "@tiptap/extension-table"
import TableRow from "@tiptap/extension-table-row"
import TableCell from "@tiptap/extension-table-cell"
import TableHeader from "@tiptap/extension-table-header"
import Image from "@tiptap/extension-image"
import Underline from "@tiptap/extension-underline"
import TextAlign from "@tiptap/extension-text-align"
import { Bold, Italic, Underline as UnderlineIcon, Strikethrough, List, ListOrdered, Quote, Code, Undo, Redo, Table2, ImageIcon, Heading1, Heading2, Heading3, AlignLeft, AlignCenter, AlignRight, Tag, Save } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import useCustomToast from "@/hooks/useCustomToast"

interface RichEditorProps {
  content?: string
  onChange?: (html: string) => void
  onSave?: () => void
  placeholder?: string
  knowledgePoints?: { id: string; name: string }[]
}

function RichEditor({ content = "", onChange, onSave, placeholder = "开始编写教案...", knowledgePoints = [] }: RichEditorProps) {
  const { showSuccessToast } = useCustomToast()
  const [lastSaved, setLastSaved] = useState("")
  const fileInputRef = useRef<HTMLInputElement>(null)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({ placeholder: placeholder }),
      Table.configure({ resizable: true }),
      TableRow, TableCell, TableHeader,
      Image,
      Underline,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content,
    onUpdate: ({ editor }) => {
      const html = editor.getHTML()
      onChange?.(html)
      // Auto-save draft to localStorage
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
      saveTimerRef.current = setTimeout(() => {
        localStorage.setItem("lesson-draft", html)
        const time = new Date().toLocaleTimeString()
        setLastSaved(time)
      }, 2000)
    },
  })

  useEffect(() => {
    // Load draft
    const draft = localStorage.getItem("lesson-draft")
    if (draft && !content && editor) {
      editor.commands.setContent(draft)
    }
  }, [editor])

  if (!editor) return null

  const ToolBtn = ({ onClick, active, icon, title }: { onClick: () => void; active?: boolean; icon: React.ReactNode; title: string }) => (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded hover:bg-muted text-sm ${active ? "bg-muted text-primary" : "text-foreground"}`}
    >
      {icon}
    </button>
  )

  const insertKnowledgeTag = (name: string) => {
    editor.chain().focus().insertContent(`<span style="background:#dbeafe;color:#1e40af;padding:2px 6px;border-radius:4px;font-size:14px;margin:0 2px">📌 ${name}</span> `).run()
  }

  const insertTable = () => {
    editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
  }

  const uploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const token = localStorage.getItem("access_token") || ""
    const fd = new FormData(); fd.append("file", file)
    const r = await fetch("/api/v1/documents/upload", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fd })
    if (r.ok) {
      // Use object URL for preview (in production, use server URL)
      const url = URL.createObjectURL(file)
      editor.chain().focus().setImage({ src: url }).run()
      showSuccessToast("图片已插入")
    }
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  return (
    <div className="border rounded-md">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 p-2 border-b bg-muted/30 sticky top-0 z-10">
        <ToolBtn onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive("bold")} icon={<Bold className="h-4 w-4" />} title="加粗" />
        <ToolBtn onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive("italic")} icon={<Italic className="h-4 w-4" />} title="斜体" />
        <ToolBtn onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive("underline")} icon={<UnderlineIcon className="h-4 w-4" />} title="下划线" />
        <ToolBtn onClick={() => editor.chain().focus().toggleStrike().run()} active={editor.isActive("strike")} icon={<Strikethrough className="h-4 w-4" />} title="删除线" />
        <span className="w-px h-5 bg-border mx-1" />
        <ToolBtn onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive("heading", { level: 1 })} icon={<Heading1 className="h-4 w-4" />} title="标题1" />
        <ToolBtn onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive("heading", { level: 2 })} icon={<Heading2 className="h-4 w-4" />} title="标题2" />
        <ToolBtn onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()} active={editor.isActive("heading", { level: 3 })} icon={<Heading3 className="h-4 w-4" />} title="标题3" />
        <span className="w-px h-5 bg-border mx-1" />
        <ToolBtn onClick={() => editor.chain().focus().toggleBulletList().run()} active={editor.isActive("bulletList")} icon={<List className="h-4 w-4" />} title="无序列表" />
        <ToolBtn onClick={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive("orderedList")} icon={<ListOrdered className="h-4 w-4" />} title="有序列表" />
        <ToolBtn onClick={() => editor.chain().focus().toggleBlockquote().run()} active={editor.isActive("blockquote")} icon={<Quote className="h-4 w-4" />} title="引用" />
        <ToolBtn onClick={() => editor.chain().focus().toggleCodeBlock().run()} active={editor.isActive("codeBlock")} icon={<Code className="h-4 w-4" />} title="代码块" />
        <span className="w-px h-5 bg-border mx-1" />
        <ToolBtn onClick={() => editor.chain().focus().setTextAlign("left").run()} active={editor.isActive({ textAlign: "left" })} icon={<AlignLeft className="h-4 w-4" />} title="左对齐" />
        <ToolBtn onClick={() => editor.chain().focus().setTextAlign("center").run()} active={editor.isActive({ textAlign: "center" })} icon={<AlignCenter className="h-4 w-4" />} title="居中" />
        <ToolBtn onClick={() => editor.chain().focus().setTextAlign("right").run()} active={editor.isActive({ textAlign: "right" })} icon={<AlignRight className="h-4 w-4" />} title="右对齐" />
        <span className="w-px h-5 bg-border mx-1" />
        <ToolBtn onClick={insertTable} icon={<Table2 className="h-4 w-4" />} title="插入表格" />
        <ToolBtn onClick={() => fileInputRef.current?.click()} icon={<ImageIcon className="h-4 w-4" />} title="插入图片" />
        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={uploadImage} />
        <span className="w-px h-5 bg-border mx-1" />
        <ToolBtn onClick={() => editor.chain().focus().undo().run()} icon={<Undo className="h-4 w-4" />} title="撤销" />
        <ToolBtn onClick={() => editor.chain().focus().redo().run()} icon={<Redo className="h-4 w-4" />} title="重做" />

        {/* Knowledge tags dropdown */}
        {knowledgePoints.length > 0 && (
          <>
            <span className="w-px h-5 bg-border mx-1" />
            <div className="relative group">
              <button type="button" className="p-1.5 rounded hover:bg-muted text-sm" title="插入知识点">
                <Tag className="h-4 w-4" />
              </button>
              <div className="absolute top-full left-0 mt-1 bg-popover border rounded-md shadow-lg p-2 hidden group-hover:block min-w-[200px] max-h-48 overflow-y-auto z-20">
                {knowledgePoints.map(kp => (
                  <button key={kp.id} type="button" className="block w-full text-left px-2 py-1 text-sm hover:bg-muted rounded" onClick={() => insertKnowledgeTag(kp.name)}>
                    📌 {kp.name}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <div className="flex-1" />

        {/* Save status */}
        {lastSaved && <span className="text-xs text-muted-foreground">已自动保存 {lastSaved}</span>}
        {onSave && (
          <Button size="sm" variant="outline" onClick={onSave} className="ml-2">
            <Save className="h-3 w-3 mr-1" />保存
          </Button>
        )}
      </div>

      {/* Editor content */}
      <div className="p-4 min-h-[400px] prose prose-sm max-w-none [&_table]:border-collapse [&_th]:border [&_th]:p-2 [&_th]:bg-muted [&_td]:border [&_td]:p-2">
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}

export default RichEditor
