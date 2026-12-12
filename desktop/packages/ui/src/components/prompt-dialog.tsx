import { useEffect, useState } from "react"
import { useStore } from "#stores/workspace"
import { Button, Dialog, DialogContent, DialogDescription, DialogTitle, Input } from "#components/ui"

export function PromptDialog() {
  const prompt = useStore((s) => s.prompt)
  const askPrompt = useStore((s) => s.askPrompt)
  const [value, setValue] = useState("")
  useEffect(() => setValue(prompt?.initial ?? ""), [prompt])
  const close = () => askPrompt(null)
  const submit = () => {
    if (!prompt || !value.trim()) return
    const p = prompt
    close()
    p.onSubmit(value.trim())
  }
  return (
    <Dialog open={!!prompt} onOpenChange={(o) => !o && close()}>
      {prompt && (
        <DialogContent>
          <form
            className="flex flex-col gap-3 p-5"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <DialogTitle className="text-sm font-semibold">{prompt.title}</DialogTitle>
            <DialogDescription className="sr-only">{prompt.label}</DialogDescription>
            <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
              {prompt.label}
              <Input autoFocus value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.currentTarget.select()} />
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" variant="default">
                {prompt.confirmLabel}
              </Button>
            </div>
          </form>
        </DialogContent>
      )}
    </Dialog>
  )
}
