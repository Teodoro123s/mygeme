import CodeMirror from "@uiw/react-codemirror";
import { sql } from "@codemirror/lang-sql";

const extensions = [sql()];

export default function SqlEditor({ value, onChange, onCreateEditor }) {
  return (
    <CodeMirror
      value={value}
      height="104px"
      extensions={extensions}
      onChange={onChange}
      onCreateEditor={(view) => {
        view.contentDOM.setAttribute("aria-label", "SQL query editor");
        onCreateEditor?.(view);
      }}
      basicSetup={{ lineNumbers: true, foldGutter: false, highlightActiveLine: true }}
      aria-label="SQL query editor"
    />
  );
}
