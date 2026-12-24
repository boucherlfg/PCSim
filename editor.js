// A full-screen text editor, opened with "edit <file>".
const editor = document.getElementById('editor');
const editorTitle = document.getElementById('editor-title');
const editorText = document.getElementById('editor-text');

// Set while the editor is open: calling it closes it.
let closeEditor = null;

commands.edit = async (arg) => {
  if (!arg) return 'edit: which file?';
  const problem = fileProblem('edit', arg);
  if (problem) return problem;
  const { name, folder } = locate(arg);
  const original = lookup(resolvePath(cwd, arg)) ?? '';

  editorTitle.textContent = 'editing: ' + arg;
  editorText.value = original;
  editor.hidden = false;
  input.disabled = true;
  fitEditor();
  editorText.setSelectionRange(0, 0);
  editorText.focus();

  const saved = await new Promise((resolve) => {
    closeEditor = (save) => {
      const changed = editorText.value !== original;
      if (!save && changed && !confirm('Discard your changes?')) return;
      resolve(save);
    };
  });

  closeEditor = null;
  editor.hidden = true;
  input.disabled = false;
  input.focus({ preventScroll: true });
  if (!saved) return '';
  folder[name] = editorText.value;
  return save();
};

document.getElementById('editor-save').addEventListener('click', () => closeEditor?.(true));
document.getElementById('editor-cancel').addEventListener('click', () => closeEditor?.(false));
editor.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    closeEditor?.(false);
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    closeEditor?.(true);
  }
});

// Keeps the editor, and so its buttons, clear of an on-screen keyboard.
function fitEditor() {
  const view = window.visualViewport;
  if (!view) return;
  editor.style.height = view.height + 'px';
  editor.style.top = view.offsetTop + 'px';
}
window.visualViewport?.addEventListener('resize', fitEditor);
window.visualViewport?.addEventListener('scroll', fitEditor);
