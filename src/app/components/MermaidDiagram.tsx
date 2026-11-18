import { useEffect, useRef } from 'react';
import mermaid from 'mermaid';

interface MermaidDiagramProps {
  chart: string;
}

export function MermaidDiagram({ chart }: MermaidDiagramProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mermaid.initialize({
      startOnLoad: true,
      theme: 'base',
      themeVariables: {
        primaryColor: '#f5f3ff',
        primaryTextColor: '#000000',
        primaryBorderColor: '#a78bfa',
        lineColor: '#9ca3af',
        secondaryColor: '#e0f2fe',
        tertiaryColor: '#f0fdf4',
      },
      flowchart: {
        useMaxWidth: true,
        htmlLabels: true,
        curve: 'linear',
      },
    });

    const renderDiagram = async () => {
      if (containerRef.current) {
        containerRef.current.innerHTML = '';
        const { svg } = await mermaid.render('mermaid-diagram', chart);
        containerRef.current.innerHTML = svg;
      }
    };

    renderDiagram();
  }, [chart]);

  return (
    <div 
      ref={containerRef} 
      className="w-full h-full flex items-center justify-center p-8 overflow-auto"
    />
  );
}
