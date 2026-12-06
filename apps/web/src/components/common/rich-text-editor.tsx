import { useEffect } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { Bold, Italic, Link as LinkIcon, List, ListOrdered } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function RichTextEditor({
  value,
  onChange,
  placeholder = 'Write your message...',
  className,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const editor = useEditor({
    extensions: [StarterKit, Link.configure({ openOnClick: false }), Placeholder.configure({ placeholder })],
    content: value,
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? '' : e.getHTML()),
  });

  // Sync external changes (e.g. template picked) without clobbering typing.
  useEffect(() => {
    if (editor && value !== (editor.isEmpty ? '' : editor.getHTML())) editor.commands.setContent(value, false);
  }, [value, editor]);

  if (!editor) return null;
  const tool = (active: boolean, label: string, onClick: () => void, icon: React.ReactNode) => (
    <Button type="button" variant={active ? 'secondary' : 'ghost'} size="icon" className="h-7 w-7" aria-label={label} aria-pressed={active} onClick={onClick}>
      {icon}
    </Button>
  );

  return (
    <div className={cn('tiptap-editor overflow-hidden rounded-md border bg-background focus-within:ring-2 focus-within:ring-ring', className)}>
      <div className="flex gap-0.5 border-b bg-muted/40 p-1">
        {tool(editor.isActive('bold'), 'Bold', () => editor.chain().focus().toggleBold().run(), <Bold />)}
        {tool(editor.isActive('italic'), 'Italic', () => editor.chain().focus().toggleItalic().run(), <Italic />)}
        {tool(editor.isActive('bulletList'), 'Bullet list', () => editor.chain().focus().toggleBulletList().run(), <List />)}
        {tool(editor.isActive('orderedList'), 'Numbered list', () => editor.chain().focus().toggleOrderedList().run(), <ListOrdered />)}
        {tool(editor.isActive('link'), 'Link', () => {
          const url = window.prompt('Link URL');
          if (url === null) return;
          if (url === '') editor.chain().focus().unsetLink().run();
          else editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
        }, <LinkIcon />)}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
