import { useEffect, useRef } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import { t } from '../lib/i18n';
import { monaco } from '../lib/monaco';
import { editorTheme, useTheme } from '../lib/theme';

interface Props {
  path: string;
  value: string;
  readOnly: boolean;
  /** Line to reveal and highlight (1-based). */
  line?: number;
  onChange: (value: string) => void;
  onSave: () => void;
}

const LANGUAGES: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  json: 'json',
  css: 'css',
  html: 'html',
  md: 'markdown',
  java: 'java',
  kt: 'kotlin',
  py: 'python',
  sql: 'sql',
  xml: 'xml',
  yml: 'yaml',
  yaml: 'yaml',
  sh: 'shell',
  ps1: 'powershell',
  go: 'go',
  rs: 'rust',
  cs: 'csharp',
  php: 'php',
  rb: 'ruby',
  scss: 'scss',
  less: 'less',
  properties: 'ini',
  ini: 'ini',
  toml: 'ini',
  dockerfile: 'dockerfile',
};

/** Monaco editor for one file; loaded on demand, so it costs nothing until a file opens. */
export default function CodeEditor({ path, value, readOnly, line, onChange, onSave }: Props) {
  const theme = useTheme();
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor>(undefined);
  const decorations = useRef<monaco.editor.IEditorDecorationsCollection>(undefined);
  const saveRef = useRef(onSave);
  useEffect(() => {
    saveRef.current = onSave;
  }, [onSave]);

  const reveal = () => {
    const editor = editorRef.current;
    if (!editor) return;
    decorations.current?.clear();
    if (!line) return;
    editor.revealLineInCenter(line);
    decorations.current = editor.createDecorationsCollection([
      {
        range: new monaco.Range(line, 1, line, 1),
        options: { isWholeLine: true, className: 'code-line-focus' },
      },
    ]);
  };

  const onMount: OnMount = (editor) => {
    editorRef.current = editor;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveRef.current());
    reveal();
  };

  useEffect(reveal, [line, path]);

  return (
    <Editor
      path={path}
      value={value}
      language={
        LANGUAGES[(path.split('/').pop() ?? '').split('.').pop()?.toLowerCase() ?? ''] ??
        'plaintext'
      }
      theme={editorTheme(theme)}
      onChange={(v) => onChange(v ?? '')}
      onMount={onMount}
      loading={<p className="empty">{t('Chargement de l’éditeur…')}</p>}
      options={{
        readOnly,
        fontSize: 12,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        automaticLayout: true,
        tabSize: 2,
        wordWrap: 'on',
      }}
    />
  );
}
