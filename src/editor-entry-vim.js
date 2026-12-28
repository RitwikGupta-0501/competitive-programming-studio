import { vim } from '@replit/codemirror-vim';
import { createCodeEditor } from './editor-core.js';

window.CFStudioCodeMirror = {
  createCodeEditor: (opts) =>
    createCodeEditor({
      ...opts,
      extraExtensions: [vim(), ...(opts?.extraExtensions || [])]
    })
};
