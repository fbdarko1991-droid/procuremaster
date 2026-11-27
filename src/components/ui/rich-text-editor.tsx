"use client";
import { useEffect } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Button } from "@/components/ui/button";
import { parseRichText } from "@/lib/rfps/content";

export function RichTextEditor({
  value,
  onChange,
  label,
  disabled = false,
}: {
  value: string;
  onChange: (value: string, plainText: string) => void;
  label: string;
  disabled?: boolean;
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ link: false, heading: { levels: [1, 2, 3] } }),
    ],
    immediatelyRender: false,
    content: parseRichText(value) ?? {
      type: "doc",
      content: [{ type: "paragraph" }],
    },
    editable: !disabled,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-label": label,
        "aria-multiline": "true",
        class:
          "min-h-48 p-4 outline-none [&_p]:mb-2 [&_h1]:text-2xl [&_h2]:text-xl [&_h3]:text-lg [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_blockquote]:border-l-2 [&_blockquote]:pl-4",
      },
    },
    onUpdate: ({ editor }) =>
      onChange(
        JSON.stringify(editor.getJSON()),
        editor.getText({ blockSeparator: "\n" }),
      ),
  });
  useEffect(() => {
    editor?.setEditable(!disabled);
  }, [editor, disabled]);
  useEffect(() => {
    if (editor && JSON.stringify(editor.getJSON()) !== value)
      editor.commands.setContent(
        parseRichText(value) ?? {
          type: "doc",
          content: [{ type: "paragraph" }],
        },
        { emitUpdate: false },
      );
  }, [editor, value]);
  return (
    <div className="overflow-hidden rounded-lg border bg-white">
      <div
        role="toolbar"
        aria-label={`${label} formatting`}
        className="flex flex-wrap gap-2 border-b bg-muted p-2"
      >
        {[
          {
            label: "Bold",
            run: () => editor?.chain().focus().toggleBold().run(),
          },
          {
            label: "Italic",
            run: () => editor?.chain().focus().toggleItalic().run(),
          },
          {
            label: "Heading",
            run: () =>
              editor?.chain().focus().toggleHeading({ level: 2 }).run(),
          },
          {
            label: "Bullet list",
            run: () => editor?.chain().focus().toggleBulletList().run(),
          },
          {
            label: "Numbered list",
            run: () => editor?.chain().focus().toggleOrderedList().run(),
          },
        ].map((action) => (
          <Button
            key={action.label}
            className="h-8 border bg-white px-3 text-foreground"
            disabled={disabled || !editor}
            onClick={action.run}
          >
            {action.label}
          </Button>
        ))}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
