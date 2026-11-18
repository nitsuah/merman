import { createContext } from 'react';

export type Tool = 'select' | 'addNode' | 'clone';

export interface EditorContextValue {
  tool: Tool;
  isDark: boolean;
  onLabelChange: (id: string, label: string) => void;
  onEdgeLabelChange: (id: string, label: string) => void;
  onCloneNode: (id: string) => void;
}

export const EditorContext = createContext<EditorContextValue>({
  tool: 'select',
  isDark: false,
  onLabelChange: () => {},
  onEdgeLabelChange: () => {},
  onCloneNode: () => {},
});
